"use client";

import { demoData, demoPasswords } from "@/lib/demo-data";
import { hasSupabaseConfig, supabase } from "@/lib/supabase";
import { readEventColor, type EventColor } from "@/lib/event-colors";
import type {
  AppData,
  Announcement,
  AssignmentRole,
  AvailabilityStatus,
  AttachmentFile,
  ChatConversation,
  ChatMessage,
  ChatPoll,
  ChatReadReceipt,
  Event as CalendarEvent,
  EventRequest,
  EventRequestInput,
  KnowledgePageId,
  LandingContent,
  Profile,
  RegistrationRequest,
  RegistrationRequestInput,
  SessionUser,
  UserRole
} from "@/lib/types";
import { knowledgePages } from "@/lib/knowledge";

const DATA_KEY = "ak-motion-data";
const SESSION_KEY = "ak-motion-session";
const PASSWORDS_KEY = "ak-motion-passwords";
const PENDING_KNOWLEDGE_KEY = "ak-motion-pending-knowledge";
const PENDING_EVENTS_KEY = "ak-motion-pending-events";

type PendingKnowledgeWrite = { content: string; pageId: KnowledgePageId; title: string; updatedAt: string; updatedBy?: string };
type PendingEventWrite = { eventId: string; patch: Partial<CalendarEvent>; updatedAt: string };

function loadPendingKnowledgeWrites(): Record<string, PendingKnowledgeWrite> {
  if (typeof window === "undefined") {
    return {};
  }
  try {
    return JSON.parse(window.localStorage.getItem(PENDING_KNOWLEDGE_KEY) ?? "{}") as Record<string, PendingKnowledgeWrite>;
  } catch {
    return {};
  }
}

function savePendingKnowledgeWrites(writes: Record<string, PendingKnowledgeWrite>) {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(PENDING_KNOWLEDGE_KEY, JSON.stringify(writes));
  } catch (error) {
    console.warn("Die ausstehende Dokumentänderung konnte nicht lokal zwischengespeichert werden.", error);
  }
}

function loadPendingEventWrites(): Record<string, PendingEventWrite> {
  if (typeof window === "undefined") {
    return {};
  }
  try {
    return JSON.parse(window.localStorage.getItem(PENDING_EVENTS_KEY) ?? "{}") as Record<string, PendingEventWrite>;
  } catch {
    return {};
  }
}

function savePendingEventWrites(writes: Record<string, PendingEventWrite>) {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(PENDING_EVENTS_KEY, JSON.stringify(writes));
  } catch (error) {
    console.warn("Die ausstehende Veranstaltungsänderung konnte nicht lokal zwischengespeichert werden.", error);
  }
}

function rememberPendingKnowledgeWrite(write: PendingKnowledgeWrite) {
  const writes = loadPendingKnowledgeWrites();
  writes[write.pageId] = write;
  savePendingKnowledgeWrites(writes);
}

function forgetPendingKnowledgeWrite(pageId: KnowledgePageId) {
  const writes = loadPendingKnowledgeWrites();
  delete writes[pageId];
  savePendingKnowledgeWrites(writes);
}

function rememberPendingEventWrite(eventId: string, patch: Partial<CalendarEvent>) {
  const writes = loadPendingEventWrites();
  writes[eventId] = {
    eventId,
    patch: { ...(writes[eventId]?.patch ?? {}), ...patch },
    updatedAt: now()
  };
  savePendingEventWrites(writes);
}

function forgetPendingEventWrite(eventId: string) {
  const writes = loadPendingEventWrites();
  delete writes[eventId];
  savePendingEventWrites(writes);
}

function cloneData(data: AppData): AppData {
  return JSON.parse(JSON.stringify(data)) as AppData;
}

function sameValue(left: unknown, right: unknown) {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function cacheData(data: AppData) {
  if (typeof window === "undefined") {
    return;
  }

  try {
    const serialized = JSON.stringify(data);
    if (window.localStorage.getItem(DATA_KEY) !== serialized) {
      window.localStorage.setItem(DATA_KEY, serialized);
    }
  } catch (error) {
    // Safari keeps a comparatively small localStorage quota. The landing page
    // can exceed it because uploaded images are currently stored as data URLs.
    // Keep a lightweight cache; Supabase remains the source of truth.
    try {
      const lightweight = cloneData(data);
      lightweight.landingContent.eventImages = [];
      lightweight.landingContent.teamImage = "";
      lightweight.landingContent.impressions = lightweight.landingContent.impressions.map((impression) => ({
        ...impression,
        images: []
      }));
      window.localStorage.removeItem(DATA_KEY);
      window.localStorage.setItem(DATA_KEY, JSON.stringify(lightweight));
    } catch (fallbackError) {
      try {
        window.localStorage.removeItem(DATA_KEY);
      } catch {
        // Storage can be unavailable entirely in restrictive Safari contexts.
      }
      console.warn("Auch der reduzierte lokale Cache konnte nicht gespeichert werden.", fallbackError);
    }
    console.warn("Der lokale Bild-Cache war voll; die Bilder werden direkt aus Supabase geladen.", error);
  }
}

function withoutDemoRecords(data: AppData): AppData {
  const demoProfileIds = new Set(demoData.profiles.map((item) => item.id));
  const demoRequestIds = new Set(demoData.requests.map((item) => item.id));
  const demoEventIds = new Set(demoData.events.map((item) => item.id));
  const demoAvailabilityIds = new Set(demoData.availability.map((item) => item.id));
  const demoAssignmentIds = new Set(demoData.assignments.map((item) => item.id));
  const demoAttendanceIds = new Set(demoData.attendance.map((item) => item.id));

  const demoLanding = demoData.landingContent;
  const landingContent = { ...data.landingContent };
  if (sameValue(landingContent.eventImages, demoLanding.eventImages)) {
    landingContent.eventImages = [];
  }
  if (landingContent.teamImage === demoLanding.teamImage) {
    landingContent.teamImage = "";
  }
  if (sameValue(landingContent.teamNames, demoLanding.teamNames)) {
    landingContent.teamNames = [];
  }
  if (sameValue(landingContent.impressions, demoLanding.impressions)) {
    landingContent.impressions = [];
  }

  return {
    ...data,
    profiles: data.profiles.filter((item) => !demoProfileIds.has(item.id)),
    requests: data.requests.filter((item) => !demoRequestIds.has(item.id)),
    events: data.events.filter((item) => !demoEventIds.has(item.id)),
    availability: data.availability.filter((item) => !demoAvailabilityIds.has(item.id)),
    assignments: data.assignments.filter((item) => !demoAssignmentIds.has(item.id)),
    attendance: data.attendance.filter((item) => !demoAttendanceIds.has(item.id)),
    landingContent
  };
}

function initialData(): AppData {
  const seeded = normalizeData(cloneData(demoData));
  return hasSupabaseConfig ? withoutDemoRecords(seeded) : seeded;
}

function normalizeLandingContent(value?: Partial<LandingContent>): LandingContent {
  const defaults = cloneData(demoData).landingContent;
  const landing = { ...defaults, ...(value ?? {}) };
  landing.eventImages = Array.isArray(value?.eventImages) ? value.eventImages : defaults.eventImages;
  landing.teamImage = typeof value?.teamImage === "string" ? value.teamImage : defaults.teamImage;
  landing.teamNames = Array.isArray(value?.teamNames) ? value.teamNames : defaults.teamNames;
  landing.teamNames = landing.teamNames.map((name) => (name === "Teamleitung" ? "Max" : name));
  landing.impressions = Array.isArray(value?.impressions) ? value.impressions : defaults.impressions;
  landing.stats = (Array.isArray(value?.stats) && value.stats.length ? value.stats : defaults.stats).map((stat) => ({
    ...stat,
    manualValue:
      stat.id === "lamps" && Number.isFinite(Number(stat.manualValue))
        ? Math.max(0, Math.round(Number(stat.manualValue)))
        : undefined
  }));

  if (landing.joinText.includes("Keine Vorerfahrung nötig") && !landing.joinText.includes("Freitag um 13:00 Uhr")) {
    landing.joinText =
      "Wir suchen Schüler, die Lust auf Technik, Verantwortung und echte Veranstaltungen haben. Keine Vorerfahrung nötig, nur Neugier und Zuverlässigkeit. Hast du Interesse? Dann komm doch gerne am Freitag um 13:00 Uhr in die Aula!";
  }

  return landing;
}

function landingSettings(value: unknown): Partial<LandingContent> {
  if (!value || typeof value !== "object") {
    return {};
  }
  return value as Partial<LandingContent>;
}

function landingContentSettings(content: LandingContent) {
  return {
    brandTitle: content.brandTitle,
    heroKicker: content.heroKicker,
    primaryButtonText: content.primaryButtonText,
    requestButtonText: content.requestButtonText,
    stats: content.stats,
    impressionsKicker: content.impressionsKicker,
    impressionsTitle: content.impressionsTitle,
    teamKicker: content.teamKicker,
    teamTitle: content.teamTitle,
    requestKicker: content.requestKicker,
    requestTitle: content.requestTitle,
    requestText: content.requestText,
    requestCta: content.requestCta
  };
}

function normalizeData(data: AppData): AppData {
  const normalized = data as AppData;
  normalized.announcements = normalized.announcements ?? [];
  normalized.registrationRequests = normalized.registrationRequests ?? [];
  normalized.landingContent = normalizeLandingContent(normalized.landingContent);
  normalized.knowledgePages = normalized.knowledgePages ?? [];
  normalized.knowledgeSuggestions = normalized.knowledgeSuggestions ?? [];
  normalized.xpAwards = normalized.xpAwards ?? [];
  normalized.preparationRatings = normalized.preparationRatings ?? [];

  knowledgePages.forEach((page) => {
    if (!normalized.knowledgePages.some((item) => item.id === page.id)) {
      normalized.knowledgePages.push({
        id: page.id,
        title: page.title,
        content: "",
        updatedAt: now()
      });
    }
  });

  return normalized;
}

function now() {
  return new Date().toISOString();
}

function id(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function attachmentFiles(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => {
      if (!item || typeof item !== "object") {
        return null;
      }
      const file = item as { name?: unknown; type?: unknown; url?: unknown };
      return typeof file.name === "string" && typeof file.url === "string"
        ? { name: file.name, type: typeof file.type === "string" ? file.type : "", url: file.url }
        : null;
    })
    .filter(Boolean) as Array<{ name: string; type: string; url: string }>;
}

export function loadData(): AppData {
  if (typeof window === "undefined") {
    return cloneData(demoData);
  }

  const existing = window.localStorage.getItem(DATA_KEY);
  if (!existing) {
    const seeded = initialData();
    cacheData(seeded);
    return seeded;
  }

  try {
    const normalized = normalizeData(JSON.parse(existing) as AppData);
    const parsed = hasSupabaseConfig ? withoutDemoRecords(normalized) : normalized;
    cacheData(parsed);
    return parsed;
  } catch {
    const seeded = initialData();
    cacheData(seeded);
    return seeded;
  }
}

export function saveData(data: AppData) {
  cacheData(data);
  window.dispatchEvent(new Event("ak-motion-data"));
}

export async function loadRemoteData(): Promise<AppData> {
  const fallback = loadData();
  if (!hasSupabaseConfig || !supabase) {
    return fallback;
  }

  const { data: authData, error: authError } = await supabase.auth.getSession();
  if (authError) {
    throw authError;
  }
  const isAuthenticated = Boolean(authData.session);

  if (!isAuthenticated) {
    const { data: landing } = await supabase
      .from("landing_content")
      .select("hero_title, hero_text, join_title, join_text, event_images, team_image, team_names, impressions, content_settings")
      .maybeSingle();
    const publicData = normalizeData({
      ...fallback,
      announcements: [],
      assignments: [],
      attendance: [],
      availability: [],
      events: [],
      knowledgePages: [],
      knowledgeSuggestions: [],
      profiles: [],
      registrationRequests: [],
      requests: [],
      landingContent: landing
        ? normalizeLandingContent({
            ...landingSettings(landing.content_settings),
            eventImages: Array.isArray(landing.event_images) ? landing.event_images : fallback.landingContent.eventImages,
            heroText: landing.hero_text,
            heroTitle: landing.hero_title,
            impressions: Array.isArray(landing.impressions) ? landing.impressions : fallback.landingContent.impressions,
            joinText: landing.join_text,
            joinTitle: landing.join_title,
            teamImage: landing.team_image,
            teamNames: Array.isArray(landing.team_names) ? landing.team_names : fallback.landingContent.teamNames
          })
        : fallback.landingContent
    });
    if (typeof window !== "undefined") {
      cacheData(publicData);
    }
    return publicData;
  }

  const [
    profilesResult,
    requestsResult,
    eventsResult,
    eventRelationsResult,
    eventColorsResult,
    availabilityResult,
    assignmentsResult,
    attendanceResult,
    registrationsResult,
    knowledgePagesResult,
    knowledgeSuggestionsResult,
    announcementsResult,
    xpAwardsResult,
    preparationRatingsResult,
    landingResult
  ] = await Promise.all([
    supabase.from("profiles").select("id, name, email, avatar_url, phone, role, created_at").order("created_at", { ascending: true }),
    supabase.from("event_requests").select("id, title, starts_at, ends_at, location, contact_name, contact_email, event_type, tech_needs, notes, presentation_files, status, created_at").order("created_at", { ascending: false }),
    supabase.from("events").select("id, title, starts_at, ends_at, location, event_type, status, contact_name, contact_email, microphone_count, tech_needs, notes, presentation_files, request_id, created_at, created_by").order("starts_at", { ascending: true }),
    supabase.from("events").select("id, related_event_id"),
    supabase.from("events").select("id, calendar_color"),
    supabase.from("event_availability").select("id, event_id, profile_id, status, updated_at"),
    supabase.from("event_assignments").select("id, event_id, profile_id, role, created_at"),
    supabase.from("event_attendance").select("id, event_id, profile_id, role, attended, created_at"),
    supabase.from("registration_requests").select("id, auth_user_id, name, email, phone, motivation, status, created_at").order("created_at", { ascending: false }),
    supabase.from("knowledge_pages").select("id, title, content, updated_at, updated_by"),
    supabase.from("knowledge_suggestions").select("id, page_id, content, author_id, author_name, created_at").order("created_at", { ascending: false }),
    supabase.from("announcements").select("id, title, body, created_by, created_at, expires_at").order("created_at", { ascending: false }),
    supabase.from("xp_awards").select("id, profile_id, amount, reason, created_by, created_at").order("created_at", { ascending: false }),
    supabase.from("event_preparation_ratings").select("id, event_id, rated_by, stars, created_at, updated_at"),
    supabase
      .from("landing_content")
      .select("hero_title, hero_text, join_title, join_text, event_images, team_image, team_names, impressions, content_settings")
      .maybeSingle()
  ]);

  const relatedEventById = new Map((eventRelationsResult.data ?? []).map((event) => [event.id, event.related_event_id]));
  const colorByEventId = new Map((eventColorsResult.data ?? []).map((event) => [event.id, readEventColor(event.calendar_color)]));
  const remote: AppData = normalizeData({
    ...fallback,
    profiles: profilesResult.data ? profilesResult.data.map((profile) => ({
      id: profile.id,
      name: profile.name,
      email: profile.email,
      avatarUrl: profile.avatar_url ?? "",
      phone: profile.phone ?? "",
      role: profile.role,
      createdAt: profile.created_at
    })) : fallback.profiles,
    requests: requestsResult.data ? requestsResult.data.map((request) => ({
      id: request.id,
      title: request.title,
      startsAt: request.starts_at,
      endsAt: request.ends_at,
      location: request.location,
      contactName: request.contact_name,
      contactEmail: request.contact_email,
      eventType: request.event_type,
      techNeeds: request.tech_needs,
      notes: request.notes,
      presentationFiles: attachmentFiles(request.presentation_files),
      status: request.status,
      createdAt: request.created_at
    })) : fallback.requests,
    events: eventsResult.data ? eventsResult.data.map((event) => ({
      id: event.id,
      title: event.title,
      startsAt: event.starts_at,
      endsAt: event.ends_at,
      location: event.location,
      eventType: event.event_type,
      status: event.status,
      contactName: event.contact_name ?? "",
      contactEmail: event.contact_email ?? "",
      microphoneCount: event.microphone_count ?? undefined,
      techNeeds: event.tech_needs,
      notes: event.notes,
      presentationFiles: attachmentFiles(event.presentation_files),
      requestId: event.request_id ?? undefined,
      relatedEventId: relatedEventById.get(event.id) ?? undefined,
      createdBy: event.created_by ?? undefined,
      calendarColor: missingColorColumn(eventColorsResult.error?.code)
        ? localColor(authData.session?.user.id, event.id)
        : colorByEventId.get(event.id) ?? null,
      createdAt: event.created_at
    })) : fallback.events,
    availability: availabilityResult.data ? availabilityResult.data.map((availability) => ({
      id: availability.id,
      eventId: availability.event_id,
      profileId: availability.profile_id,
      status: availability.status,
      updatedAt: availability.updated_at
    })) : fallback.availability,
    assignments: assignmentsResult.data ? assignmentsResult.data.map((assignment) => ({
      id: assignment.id,
      eventId: assignment.event_id,
      profileId: assignment.profile_id,
      role: assignment.role,
      createdAt: assignment.created_at
    })) : fallback.assignments,
    attendance: attendanceResult.data ? attendanceResult.data.map((attendance) => ({
      id: attendance.id,
      eventId: attendance.event_id,
      profileId: attendance.profile_id,
      role: attendance.role,
      attended: attendance.attended,
      createdAt: attendance.created_at
    })) : fallback.attendance,
    registrationRequests: registrationsResult.data ? registrationsResult.data.map((request) => ({
      id: request.id,
      authUserId: request.auth_user_id ?? undefined,
      name: request.name,
      email: request.email,
      phone: request.phone ?? "",
      motivation: request.motivation,
      status: request.status,
      createdAt: request.created_at
    })) : fallback.registrationRequests,
    knowledgePages: knowledgePagesResult.data ? knowledgePagesResult.data.map((page) => ({
      id: page.id,
      title: page.title,
      content: page.content,
      updatedAt: page.updated_at,
      updatedBy: page.updated_by ?? undefined
    })) : fallback.knowledgePages,
    knowledgeSuggestions: knowledgeSuggestionsResult.data ? knowledgeSuggestionsResult.data.map((suggestion) => ({
      id: suggestion.id,
      pageId: suggestion.page_id,
      content: suggestion.content,
      authorId: suggestion.author_id,
      authorName: suggestion.author_name,
      createdAt: suggestion.created_at
    })) : fallback.knowledgeSuggestions,
    announcements: announcementsResult.data ? announcementsResult.data.map((announcement) => ({
      id: announcement.id,
      title: announcement.title,
      body: announcement.body,
      createdBy: announcement.created_by ?? undefined,
      createdAt: announcement.created_at,
      expiresAt: announcement.expires_at ?? undefined
    })) : fallback.announcements,
    xpAwards: xpAwardsResult.data ? xpAwardsResult.data.map((award) => ({
      id: award.id,
      profileId: award.profile_id,
      amount: award.amount,
      reason: award.reason,
      createdBy: award.created_by ?? undefined,
      createdAt: award.created_at
    })) : fallback.xpAwards,
    preparationRatings: preparationRatingsResult.data ? preparationRatingsResult.data.map((rating) => ({
      id: rating.id,
      eventId: rating.event_id,
      ratedBy: rating.rated_by,
      stars: rating.stars,
      createdAt: rating.created_at,
      updatedAt: rating.updated_at
    })) : fallback.preparationRatings,
    landingContent: landingResult.data
      ? normalizeLandingContent({
          ...landingSettings(landingResult.data.content_settings),
          heroTitle: landingResult.data.hero_title,
          heroText: landingResult.data.hero_text,
          joinTitle: landingResult.data.join_title,
          joinText: landingResult.data.join_text,
          eventImages: Array.isArray(landingResult.data.event_images) ? landingResult.data.event_images : fallback.landingContent.eventImages,
          teamImage: landingResult.data.team_image,
          teamNames: Array.isArray(landingResult.data.team_names) ? landingResult.data.team_names : fallback.landingContent.teamNames,
          impressions: Array.isArray(landingResult.data.impressions) ? landingResult.data.impressions : fallback.landingContent.impressions
        })
      : fallback.landingContent
  });

  const pendingKnowledge = loadPendingKnowledgeWrites();
  Object.values(pendingKnowledge).forEach((write) => {
    const page = remote.knowledgePages.find((item) => item.id === write.pageId);
    if (page) {
      page.content = write.content;
      page.updatedAt = write.updatedAt;
      page.updatedBy = write.updatedBy;
    } else {
      remote.knowledgePages.push({
        id: write.pageId,
        title: write.title,
        content: write.content,
        updatedAt: write.updatedAt,
        updatedBy: write.updatedBy
      });
    }
  });

  const pendingEvents = loadPendingEventWrites();
  Object.values(pendingEvents).forEach((write) => {
    const event = remote.events.find((item) => item.id === write.eventId);
    if (event) {
      Object.assign(event, write.patch);
    }
  });

  const optimisticEvents = fallback.events.filter((event) => event.id.startsWith("optimistic-event-"));
  optimisticEvents.forEach((event) => {
    const remoteHasCreatedEvent = remote.events.some(
      (remoteEvent) =>
        remoteEvent.title === event.title &&
        remoteEvent.startsAt === event.startsAt &&
        remoteEvent.endsAt === event.endsAt &&
        remoteEvent.location === event.location
    );
    if (!remoteHasCreatedEvent && !remote.events.some((remoteEvent) => remoteEvent.id === event.id)) {
      remote.events.unshift(event);
    }
  });

  const optimisticAssignments = fallback.assignments.filter((assignment) =>
    assignment.id.startsWith("optimistic-assignment-")
  );
  optimisticAssignments.forEach((assignment) => {
    const remoteHasAssignment = remote.assignments.some(
      (remoteAssignment) =>
        remoteAssignment.eventId === assignment.eventId &&
        remoteAssignment.profileId === assignment.profileId &&
        remoteAssignment.role === assignment.role
    );
    if (!remoteHasAssignment) {
      remote.assignments.push(assignment);
    }
  });

  if (typeof window !== "undefined") {
    cacheData(remote);
    if (Object.keys(pendingKnowledge).length || Object.keys(pendingEvents).length) {
      void flushPendingRemoteWrites();
    }
  }

  return remote;
}

export function getSession(): SessionUser | null {
  if (typeof window === "undefined") {
    return null;
  }

  const raw = window.localStorage.getItem(SESSION_KEY);
  return raw ? (JSON.parse(raw) as SessionUser) : null;
}

export function saveSession(user: SessionUser | null) {
  if (!user) {
    window.localStorage.removeItem(SESSION_KEY);
  } else {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(user));
  }
  window.dispatchEvent(new Event("ak-motion-session"));
}

function loadPasswords() {
  if (typeof window === "undefined") {
    return demoPasswords;
  }

  const raw = window.localStorage.getItem(PASSWORDS_KEY);
  if (!raw) {
    const seeded = { ...demoPasswords };
    window.localStorage.setItem(PASSWORDS_KEY, JSON.stringify(seeded));
    return seeded;
  }

  try {
    return { ...demoPasswords, ...(JSON.parse(raw) as Record<string, string>) };
  } catch {
    const seeded = { ...demoPasswords };
    window.localStorage.setItem(PASSWORDS_KEY, JSON.stringify(seeded));
    return seeded;
  }
}

function savePassword(email: string, password: string) {
  const passwords = loadPasswords();
  passwords[email.trim().toLowerCase()] = password;
  window.localStorage.setItem(PASSWORDS_KEY, JSON.stringify(passwords));
}

function deletePassword(email: string) {
  const passwords = loadPasswords();
  delete passwords[email.trim().toLowerCase()];
  window.localStorage.setItem(PASSWORDS_KEY, JSON.stringify(passwords));
}

async function authHeaders() {
  const { data } = await supabase!.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error("Nicht angemeldet.");
  }

  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json"
  };
}

async function readApiError(response: Response, fallback: string) {
  try {
    const body = (await response.json()) as { error?: string };
    return body.error ?? fallback;
  } catch {
    return fallback;
  }
}

function eventPatchToRemotePatch(patch: Partial<CalendarEvent>) {
  const remotePatch: Record<string, unknown> = {};
  if (patch.title !== undefined) remotePatch.title = patch.title;
  if (patch.startsAt !== undefined) remotePatch.starts_at = patch.startsAt;
  if (patch.endsAt !== undefined) remotePatch.ends_at = patch.endsAt;
  if (patch.location !== undefined) remotePatch.location = patch.location;
  if (patch.eventType !== undefined) remotePatch.event_type = patch.eventType;
  if (patch.status !== undefined) remotePatch.status = patch.status;
  if (patch.contactName !== undefined) remotePatch.contact_name = patch.contactName;
  if (patch.contactEmail !== undefined) remotePatch.contact_email = patch.contactEmail;
  if (patch.microphoneCount !== undefined) remotePatch.microphone_count = patch.microphoneCount;
  if (patch.techNeeds !== undefined) remotePatch.tech_needs = patch.techNeeds;
  if (patch.notes !== undefined) remotePatch.notes = patch.notes;
  if (patch.presentationFiles !== undefined) remotePatch.presentation_files = patch.presentationFiles;
  if (patch.requestId !== undefined) remotePatch.request_id = patch.requestId;
  if (patch.relatedEventId !== undefined) remotePatch.related_event_id = patch.relatedEventId || null;
  return remotePatch;
}

const editorBlockSelector =
  ":scope > p, :scope > div:not(.notion-page-link), :scope > h1, :scope > h2, :scope > h3, :scope > details, :scope > ul, :scope > ol, :scope > table, :scope > figure, :scope > .notion-page-link, li";

function editorMergeBlocks(root: HTMLElement) {
  return Array.from(root.querySelectorAll<HTMLElement>(editorBlockSelector)).filter(
    (block) => !block.closest(".notion-page-link") || block.classList.contains("notion-page-link")
  );
}

function mergeEditorHtml(remoteHtml: string, localHtml: string) {
  if (typeof document === "undefined") {
    return localHtml;
  }

  const trimmedLocal = localHtml.trim();
  if (!trimmedLocal) {
    return localHtml;
  }

  const remoteRoot = document.createElement("div");
  const localRoot = document.createElement("div");
  remoteRoot.innerHTML = remoteHtml.trim();
  localRoot.innerHTML = trimmedLocal;

  const localBlocks = editorMergeBlocks(localRoot).filter((block) => block.dataset.liveBlockId);
  const remoteBlocks = editorMergeBlocks(remoteRoot).filter((block) => block.dataset.liveBlockId);
  if (!localBlocks.length || !remoteBlocks.length) {
    return localHtml;
  }

  localBlocks.forEach((localBlock, index) => {
    const blockId = localBlock.dataset.liveBlockId;
    if (!blockId) {
      return;
    }

    const existingRemoteBlock = editorMergeBlocks(remoteRoot).find((block) => block.dataset.liveBlockId === blockId);
    const clonedLocalBlock = localBlock.cloneNode(true) as HTMLElement;
    if (existingRemoteBlock) {
      if (existingRemoteBlock.outerHTML !== clonedLocalBlock.outerHTML) {
        const mergedBlock = mergeEditorBlock(existingRemoteBlock, clonedLocalBlock);
        existingRemoteBlock.replaceWith(mergedBlock);
      }
      return;
    }

    const previousLocalId = localBlocks
      .slice(0, index)
      .reverse()
      .find((block) => block.dataset.liveBlockId)?.dataset.liveBlockId;
    const nextLocalId = localBlocks.slice(index + 1).find((block) => block.dataset.liveBlockId)?.dataset.liveBlockId;
    const previousRemote = previousLocalId
      ? editorMergeBlocks(remoteRoot).find((block) => block.dataset.liveBlockId === previousLocalId)
      : null;
    const nextRemote = nextLocalId
      ? editorMergeBlocks(remoteRoot).find((block) => block.dataset.liveBlockId === nextLocalId)
      : null;

    if (previousRemote) {
      previousRemote.after(clonedLocalBlock);
    } else if (nextRemote) {
      nextRemote.before(clonedLocalBlock);
    } else {
      remoteRoot.append(clonedLocalBlock);
    }
  });

  return remoteRoot.innerHTML;
}

function mergeEditorBlock(remoteBlock: HTMLElement, localBlock: HTMLElement) {
  if (remoteBlock.tagName !== localBlock.tagName || remoteBlock.querySelector("table, figure, img, video, audio")) {
    return localBlock;
  }

  const remoteText = remoteBlock.textContent ?? "";
  const localText = localBlock.textContent ?? "";
  if (!remoteText || !localText || remoteText === localText) {
    return localBlock;
  }

  const mergedText = mergeConcurrentPlainText(remoteText, localText);
  if (mergedText === localText) {
    return localBlock;
  }

  const mergedBlock = localBlock.cloneNode(true) as HTMLElement;
  replaceMergeBlockText(mergedBlock, mergedText);
  return mergedBlock;
}

function mergeConcurrentPlainText(remoteText: string, localText: string) {
  if (remoteText.includes(localText)) {
    return remoteText;
  }
  if (localText.includes(remoteText)) {
    return localText;
  }

  let prefixLength = 0;
  while (
    prefixLength < remoteText.length &&
    prefixLength < localText.length &&
    remoteText[prefixLength] === localText[prefixLength]
  ) {
    prefixLength += 1;
  }

  let suffixLength = 0;
  while (
    suffixLength < remoteText.length - prefixLength &&
    suffixLength < localText.length - prefixLength &&
    remoteText[remoteText.length - 1 - suffixLength] === localText[localText.length - 1 - suffixLength]
  ) {
    suffixLength += 1;
  }

  const prefix = localText.slice(0, prefixLength);
  const suffix = suffixLength ? localText.slice(localText.length - suffixLength) : "";
  const remoteMiddle = remoteText.slice(prefixLength, suffixLength ? remoteText.length - suffixLength : remoteText.length);
  const localMiddle = localText.slice(prefixLength, suffixLength ? localText.length - suffixLength : localText.length);
  const middle = localMiddle.includes(remoteMiddle)
    ? localMiddle
    : remoteMiddle.includes(localMiddle)
      ? remoteMiddle
      : `${remoteMiddle}${localMiddle}`;

  return `${prefix}${middle}${suffix}`;
}

function replaceMergeBlockText(block: HTMLElement, text: string) {
  if (block.matches("ul, ol")) {
    const item = block.querySelector("li");
    if (item) {
      item.textContent = text;
    }
    return;
  }

  if (block.matches("details")) {
    const summary = block.querySelector("summary");
    if (summary) {
      summary.textContent = text;
    }
    return;
  }

  const paragraph = block.classList.contains("callout-block") ? block.querySelector("p") : null;
  if (paragraph) {
    paragraph.textContent = text;
    return;
  }

  block.textContent = text;
}

function updateLocalKnowledgePage(pageId: KnowledgePageId, title: string, content: string, updatedAt: string, updatedBy?: string) {
  const localData = loadData();
  const localPage = localData.knowledgePages.find((item) => item.id === pageId);
  if (localPage) {
    localPage.content = content;
    localPage.updatedAt = updatedAt;
    localPage.updatedBy = updatedBy;
  } else {
    localData.knowledgePages.push({ id: pageId, title, content, updatedAt, updatedBy });
  }
  saveData(localData);
}

function updateLocalEvent(eventId: string, patch: Partial<CalendarEvent>) {
  const data = loadData();
  const event = data.events.find((item) => item.id === eventId);
  if (event) {
    Object.assign(event, patch);
    saveData(data);
  }
}

async function flushPendingRemoteWrites() {
  if (!hasSupabaseConfig || !supabase) {
    return;
  }

  const knowledgeWrites = loadPendingKnowledgeWrites();
  await Promise.all(
    Object.values(knowledgeWrites).map(async (write) => {
      const { error } = await supabase!.from("knowledge_pages").upsert({
        id: write.pageId,
        title: write.title,
        content: write.content,
        updated_at: write.updatedAt,
        updated_by: write.updatedBy ?? null
      });
      if (!error) {
        forgetPendingKnowledgeWrite(write.pageId);
      }
    })
  );

  const eventWrites = loadPendingEventWrites();
  await Promise.all(
    Object.values(eventWrites).map(async (write) => {
      const { error } = await supabase!.from("events").update(eventPatchToRemotePatch(write.patch)).eq("id", write.eventId);
      if (!error) {
        forgetPendingEventWrite(write.eventId);
      }
    })
  );
}

export async function login(email: string, password: string): Promise<SessionUser> {
  if (hasSupabaseConfig && supabase) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
      throw new Error(error?.message ?? "Login fehlgeschlagen.");
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("id, name, email, avatar_url, phone, role")
      .eq("id", data.user.id)
      .single();

    if (!profile) {
      await supabase.auth.signOut();
      throw new Error("Kein Profil für diesen Account gefunden.");
    }

    const profileWithDetails = {
      id: profile.id,
      email: profile.email,
      name: profile.name,
      avatarUrl: profile.avatar_url ?? "",
      phone: profile.phone ?? "",
      role: profile.role
    } satisfies SessionUser;
    const sessionUser: SessionUser = {
      id: profileWithDetails.id,
      email: profileWithDetails.email,
      name: profileWithDetails.name,
      avatarUrl: profileWithDetails.avatarUrl,
      phone: profileWithDetails.phone,
      role: profileWithDetails.role
    };
    saveSession(sessionUser);
    return sessionUser;
  }

  const normalized = email.trim().toLowerCase();
  if (loadPasswords()[normalized] !== password) {
    throw new Error("Demo-Login fehlgeschlagen. Probiere admin@ak-motion.local / admin123.");
  }

  const profile = loadData().profiles.find((item) => item.email === normalized);
  if (!profile) {
    throw new Error("Profil nicht gefunden.");
  }

  const sessionUser: SessionUser = {
    id: profile.id,
    email: profile.email,
    name: profile.name,
    avatarUrl: profile.avatarUrl,
    phone: profile.phone,
    role: profile.role
  };
  saveSession(sessionUser);
  return sessionUser;
}

export async function createPublicRequest(input: EventRequestInput) {
  if (!(Date.parse(input.endsAt) > Date.parse(input.startsAt))) {
    throw new Error("Das Ende muss nach dem Beginn liegen.");
  }
  if (hasSupabaseConfig && supabase) {
    const { error } = await supabase
      .from("event_requests")
      .insert({
        title: input.title,
        starts_at: input.startsAt,
        ends_at: input.endsAt,
        location: input.location,
        contact_name: input.contactName,
        contact_email: input.contactEmail,
        event_type: input.eventType,
        tech_needs: input.techNeeds ?? "",
        notes: input.notes,
        presentation_files: input.presentationFiles ?? [],
        status: "pending"
      });

    if (error) {
      throw new Error(error.message);
    }

    return {
      ...input,
      id: "submitted",
      techNeeds: input.techNeeds ?? "",
      presentationFiles: input.presentationFiles ?? [],
      status: "pending",
      createdAt: now()
    } satisfies EventRequest;
  }

  const data = loadData();
  const request: EventRequest = {
    ...input,
    id: id("request"),
    status: "pending",
    createdAt: now()
  };
  data.requests.unshift(request);
  saveData(data);
  return request;
}

export async function createRegistrationRequest(input: RegistrationRequestInput) {
  if (hasSupabaseConfig && supabase) {
    const response = await fetch("/api/registration-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: input.name,
        email: input.email,
        phone: input.phone,
        password: input.password,
        motivation: input.motivation
      })
    });
    if (!response.ok) {
      throw new Error(await readApiError(response, "Account konnte nicht erstellt werden."));
    }
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }

  const data = loadData();
  const email = input.email.trim().toLowerCase();

  if (data.profiles.some((profile) => profile.email === email)) {
    throw new Error("Für diese E-Mail gibt es bereits einen Account.");
  }

  const existing = data.registrationRequests.find((request) => request.email === email && request.status === "pending");
  if (existing) {
    throw new Error("Für diese E-Mail liegt bereits eine Bewerbung vor.");
  }

  const request: RegistrationRequest = {
    id: id("registration"),
    name: input.name.trim(),
    email,
    phone: input.phone?.trim(),
    motivation: input.motivation.trim(),
    status: "pending",
    createdAt: now()
  };
  data.registrationRequests.unshift(request);
  if (input.password) {
    savePassword(email, input.password);
  }
  saveData(data);
  return request;
}

export async function approveRegistrationRequest(requestId: string) {
  if (hasSupabaseConfig && supabase) {
    const response = await fetch(`/api/admin/registration-requests/${requestId}/approve`, {
      method: "POST",
      headers: await authHeaders()
    });
    if (!response.ok) {
      throw new Error(await readApiError(response, "Anfrage konnte nicht angenommen werden."));
    }
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }

  const data = loadData();
  const request = data.registrationRequests.find((item) => item.id === requestId);
  if (!request) {
    return;
  }

  request.status = "approved";
  let profile = data.profiles.find((item) => item.email === request.email);
  if (!profile) {
    profile = {
      id: id("profile"),
      name: request.name,
      email: request.email,
      avatarUrl: "",
      phone: request.phone ?? "",
      role: "technician",
      createdAt: now()
    };
    data.profiles.push(profile);
  }
  data.registrationRequests = data.registrationRequests.filter((item) => item.id !== requestId);
  saveData(data);
}

export async function rejectRegistrationRequest(requestId: string) {
  if (hasSupabaseConfig && supabase) {
    const { error } = await supabase.from("registration_requests").update({ status: "rejected" }).eq("id", requestId);
    if (error) {
      throw new Error(error.message);
    }
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }

  const data = loadData();
  const request = data.registrationRequests.find((item) => item.id === requestId);
  if (request) {
    request.status = "rejected";
    saveData(data);
  }
}

export async function deleteRegistrationRequest(requestId: string) {
  if (hasSupabaseConfig && supabase) {
    const { error } = await supabase.from("registration_requests").delete().eq("id", requestId);
    if (error) {
      throw new Error(error.message);
    }
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }

  const data = loadData();
  data.registrationRequests = data.registrationRequests.filter((item) => item.id !== requestId);
  saveData(data);
}

export async function approveRequest(requestId: string) {
  const data = loadData();
  const request = data.requests.find((item) => item.id === requestId);
  if (!request) {
    return;
  }

  if (hasSupabaseConfig && supabase) {
    const { error: requestError } = await supabase.from("event_requests").update({ status: "approved" }).eq("id", requestId);
    const { error: eventError } = await supabase.from("events").insert({
      title: request.title,
      starts_at: request.startsAt,
      ends_at: request.endsAt,
      location: request.location,
      event_type: request.eventType,
      status: "Nicht begonnen",
      contact_name: request.contactName,
      contact_email: request.contactEmail,
      tech_needs: request.techNeeds,
      presentation_files: request.presentationFiles ?? [],
      notes: `${request.notes}\nKontakt: ${request.contactName} (${request.contactEmail})`.trim(),
      request_id: request.id
    });
    if (requestError || eventError) {
      throw new Error(requestError?.message ?? eventError?.message ?? "Anfrage konnte nicht angenommen werden.");
    }
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }

  request.status = "approved";
  const event: CalendarEvent = {
    id: id("event"),
    title: request.title,
    startsAt: request.startsAt,
    endsAt: request.endsAt,
    location: request.location,
    eventType: request.eventType,
    status: "Nicht begonnen",
    contactName: request.contactName,
    contactEmail: request.contactEmail,
    techNeeds: request.techNeeds,
    notes: `${request.notes}\nKontakt: ${request.contactName} (${request.contactEmail})`.trim(),
    presentationFiles: request.presentationFiles ?? [],
    requestId: request.id,
    createdBy: getSession()?.id,
    createdAt: now()
  };
  data.events.unshift(event);
  saveData(data);
}

export async function rejectRequest(requestId: string) {
  if (hasSupabaseConfig && supabase) {
    const { error } = await supabase.from("event_requests").update({ status: "rejected" }).eq("id", requestId);
    if (error) {
      throw new Error(error.message);
    }
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }

  const data = loadData();
  const request = data.requests.find((item) => item.id === requestId);
  if (request) {
    request.status = "rejected";
    saveData(data);
  }
}

export async function deleteRequest(requestId: string) {
  if (hasSupabaseConfig && supabase) {
    const { error } = await supabase.from("event_requests").delete().eq("id", requestId);
    if (error) {
      throw new Error(error.message);
    }
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }

  const data = loadData();
  data.requests = data.requests.filter((item) => item.id !== requestId);
  saveData(data);
}

export async function createEvent(input: Omit<CalendarEvent, "id" | "createdAt">) {
  if (hasSupabaseConfig && supabase) {
    const { data, error } = await supabase
      .from("events")
      .insert({
        title: input.title,
        starts_at: input.startsAt,
        ends_at: input.endsAt,
        location: input.location,
        event_type: input.eventType,
        status: input.status ?? "Nicht begonnen",
        contact_name: input.contactName,
        contact_email: input.contactEmail,
        microphone_count: input.microphoneCount,
        tech_needs: input.techNeeds,
        notes: input.notes,
        presentation_files: input.presentationFiles ?? [],
        request_id: input.requestId
      })
      .select("id, title, starts_at, ends_at, location, event_type, status, contact_name, contact_email, microphone_count, tech_needs, notes, presentation_files, request_id, created_at, created_by")
      .single();
    if (error || !data) {
      throw new Error(error?.message ?? "Veranstaltung konnte nicht erstellt werden.");
    }
    void broadcastRemoteDataChange("event-created");
    void (async () => {
      const response = await fetch("/api/push/event", {
        method: "POST",
        headers: await authHeaders(),
        body: JSON.stringify({ eventId: data.id })
      });
      if (!response.ok) console.warn("Veranstaltungs-Hinweis fehlgeschlagen:", response.status);
    })().catch((error) => console.warn("Veranstaltungs-Hinweis konnte nicht gestartet werden:", error));
    return {
      id: data.id,
      title: data.title,
      startsAt: data.starts_at,
      endsAt: data.ends_at,
      location: data.location,
      eventType: data.event_type,
      status: data.status,
      contactName: data.contact_name ?? "",
      contactEmail: data.contact_email ?? "",
      microphoneCount: data.microphone_count ?? undefined,
      techNeeds: data.tech_needs,
      notes: data.notes,
      presentationFiles: attachmentFiles(data.presentation_files),
      requestId: data.request_id ?? undefined,
      createdBy: data.created_by ?? undefined,
      createdAt: data.created_at
    } satisfies CalendarEvent;
  }

  const data = loadData();
  const event: CalendarEvent = {
    ...input,
    createdBy: getSession()?.id,
    id: id("event"),
    createdAt: now()
  };
  data.events.unshift(event);
  saveData(data);
  return event;
}

async function broadcastRemoteDataChange(reason: string) {
  if (!supabase) {
    return;
  }
  const supabaseClient = supabase;
  const channel = supabaseClient.channel("ak-motion-app-data");
  channel.subscribe((status) => {
    if (status !== "SUBSCRIBED") {
      return;
    }
    void channel
      .send({ type: "broadcast", event: "data_changed", payload: { reason, at: Date.now() } })
      .finally(() => supabaseClient.removeChannel(channel));
  });
}

export async function deleteEvent(eventId: string) {
  if (hasSupabaseConfig && supabase) {
    // Foreign keys remove assignments, availability and attendance atomically.
    const { data: removed, error } = await supabase.from("events").delete().eq("id", eventId).select("id").maybeSingle();
    if (error) {
      throw new Error(error.message);
    }
    if (!removed) throw new Error("Die Veranstaltung konnte nicht gelöscht werden. Bitte prüfe deine Berechtigung und aktualisiere den Kalender.");
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }

  const data = loadData();
  data.events = data.events.filter((item) => item.id !== eventId);
  data.availability = data.availability.filter((item) => item.eventId !== eventId);
  data.assignments = data.assignments.filter((item) => item.eventId !== eventId);
  data.attendance = data.attendance.filter((item) => item.eventId !== eventId);
  saveData(data);
}

export async function setAvailability(eventId: string, profileId: string, status: AvailabilityStatus) {
  if (hasSupabaseConfig && supabase) {
    const { error } = await supabase
      .from("event_availability")
      .upsert(
        {
          event_id: eventId,
          profile_id: profileId,
          status,
          updated_at: now()
        },
        { onConflict: "event_id,profile_id" }
      );
    if (error) {
      throw new Error(error.message);
    }
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }

  const data = loadData();
  const existing = data.availability.find((item) => item.eventId === eventId && item.profileId === profileId);
  if (existing) {
    existing.status = status;
    existing.updatedAt = now();
  } else {
    data.availability.push({
      id: id("availability"),
      eventId,
      profileId,
      status,
      updatedAt: now()
    });
  }
  saveData(data);
}

export async function addAssignment(eventId: string, profileId: string, role: AssignmentRole) {
  if (hasSupabaseConfig && supabase) {
    const { error } = await supabase
      .from("event_assignments")
      .upsert(
        {
          event_id: eventId,
          profile_id: profileId,
          role
        },
        { onConflict: "event_id,profile_id,role" }
      );
    if (error) {
      throw new Error(error.message);
    }
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }

  const data = loadData();
  const duplicate = data.assignments.some(
    (item) => item.eventId === eventId && item.profileId === profileId && item.role === role
  );
  if (!duplicate) {
    data.assignments.push({
      id: id("assignment"),
      eventId,
      profileId,
      role,
      createdAt: now()
    });
  }
  saveData(data);
}

export async function removeAssignment(eventId: string, profileId: string, role: AssignmentRole) {
  if (hasSupabaseConfig && supabase) {
    const { error: assignmentError } = await supabase
      .from("event_assignments")
      .delete()
      .eq("event_id", eventId)
      .eq("profile_id", profileId)
      .eq("role", role);
    const { error: attendanceError } = await supabase
      .from("event_attendance")
      .delete()
      .eq("event_id", eventId)
      .eq("profile_id", profileId)
      .eq("role", role);
    if (assignmentError || attendanceError) {
      throw new Error(assignmentError?.message ?? attendanceError?.message ?? "Einteilung konnte nicht entfernt werden.");
    }
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }

  const data = loadData();
  data.assignments = data.assignments.filter(
    (item) => !(item.eventId === eventId && item.profileId === profileId && item.role === role)
  );
  data.attendance = data.attendance.filter(
    (item) => !(item.eventId === eventId && item.profileId === profileId && item.role === role)
  );
  saveData(data);
}

export async function markAttendance(eventId: string, profileId: string, role: AssignmentRole) {
  if (hasSupabaseConfig && supabase) {
    const { data: existing, error: selectError } = await supabase
      .from("event_attendance")
      .select("id, attended")
      .eq("event_id", eventId)
      .eq("profile_id", profileId)
      .eq("role", role)
      .maybeSingle();
    if (selectError) {
      throw new Error(selectError.message);
    }

    const nextAttended = !(existing?.attended ?? false);
    const { error } = existing
      ? await supabase.from("event_attendance").update({ attended: nextAttended }).eq("id", existing.id)
      : await supabase.from("event_attendance").insert({
          event_id: eventId,
          profile_id: profileId,
          role,
          attended: true
        });
    if (error) {
      throw new Error(error.message);
    }
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }

  const data = loadData();
  const existing = data.attendance.find(
    (item) => item.eventId === eventId && item.profileId === profileId && item.role === role
  );
  if (existing) {
    existing.attended = !existing.attended;
  } else {
    data.attendance.push({
      id: id("attendance"),
      eventId,
      profileId,
      role,
      attended: true,
      createdAt: now()
    });
  }
  saveData(data);
}

export async function updateEventNotes(eventId: string, notes: string) {
  if (hasSupabaseConfig) {
    rememberPendingEventWrite(eventId, { notes });
  }

  updateLocalEvent(eventId, { notes });

  if (hasSupabaseConfig && supabase) {
    const { error } = await supabase.from("events").update({ notes }).eq("id", eventId);
    if (error) {
      throw new Error(error.message);
    }
    forgetPendingEventWrite(eventId);
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }
}

export async function updateEvent(eventId: string, patch: Partial<CalendarEvent>) {
  if (hasSupabaseConfig) {
    rememberPendingEventWrite(eventId, patch);
  }

  updateLocalEvent(eventId, patch);

  if (hasSupabaseConfig && supabase) {
    const { error } = await supabase.from("events").update(eventPatchToRemotePatch(patch)).eq("id", eventId);
    if (error) {
      throw new Error(error.message);
    }
    forgetPendingEventWrite(eventId);
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }
}

function missingColorColumn(code?: string) {
  return code === "PGRST204" || code === "42703";
}

function localColor(userId: string | undefined, eventId: string) {
  try {
    return userId ? readEventColor(localStorage.getItem(`motion:color:${userId}:${eventId}`)) : null;
  } catch { return null; }
}

export async function saveEventColor(eventId: string, color: EventColor | null) {
  if (!supabase) {
    updateLocalEvent(eventId, { calendarColor: color });
    return "demo";
  }
  const { data, error } = await supabase.from("events").update({ calendar_color: color })
    .eq("id", eventId).select("id, calendar_color").maybeSingle();
  if (missingColorColumn(error?.code)) {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error("Bitte melde dich erneut an.");
    const key = `motion:color:${session.user.id}:${eventId}`;
    if (color) localStorage.setItem(key, color);
    else localStorage.removeItem(key);
    return "local";
  }
  if (error || !data || data.calendar_color !== color) {
    throw new Error(error?.code === "42501" || (!error && !data)
      ? "Du darfst die Farbe dieser Veranstaltung nicht ändern."
      : "Farbe konnte nicht gespeichert werden. Bitte versuche es erneut.");
  }
  return "shared";
}

export async function updateProfile(profileId: string, patch: Partial<Pick<Profile, "avatarUrl" | "name" | "phone">>) {
  if (hasSupabaseConfig && supabase) {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error("Bitte melde dich erneut an, um dein Profil zu speichern.");
    const response = await fetch("/api/profile", {
      method: "PATCH",
      headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify(patch)
    });
    if (!response.ok) {
      const result = await response.json().catch(() => null) as { error?: string } | null;
      throw new Error(result?.error ?? "Profil konnte nicht gespeichert werden.");
    }
  }

  const data = loadData();
  const profile = data.profiles.find((item) => item.id === profileId);
  if (!profile) {
    return;
  }

  Object.assign(profile, patch);
  saveData(data);

  const session = getSession();
  if (session?.id === profileId) {
    saveSession({
      ...session,
      avatarUrl: profile.avatarUrl,
      name: profile.name,
      phone: profile.phone
    });
  }
}

export async function changePassword(email: string, currentPassword: string, newPassword: string) {
  if (newPassword.length < 6) {
    throw new Error("Das neue Passwort muss mindestens 6 Zeichen lang sein.");
  }

  if (hasSupabaseConfig && supabase) {
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password: currentPassword });
    if (signInError) {
      throw new Error("Das aktuelle Passwort ist nicht korrekt.");
    }
    const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
    if (updateError) {
      throw new Error(updateError.message);
    }
    return;
  }

  if (loadPasswords()[email.trim().toLowerCase()] !== currentPassword) {
    throw new Error("Das aktuelle Passwort ist nicht korrekt.");
  }
  savePassword(email, newPassword);
}

export async function updateKnowledgePage(pageId: KnowledgePageId, content: string, user?: SessionUser | null) {
  const title = knowledgePages.find((page) => page.id === pageId)?.title ?? pageId;
  const updatedAt = now();
  const updatedBy = user?.name;
  if (hasSupabaseConfig) {
    rememberPendingKnowledgeWrite({ pageId, title, content, updatedAt, updatedBy });
  }

  updateLocalKnowledgePage(pageId, title, content, updatedAt, updatedBy);

  if (hasSupabaseConfig && supabase) {
    const { error } = await supabase.from("knowledge_pages").upsert({
      id: pageId,
      title,
      content,
      updated_at: updatedAt,
      updated_by: updatedBy ?? null
    });
    if (error) {
      throw new Error(error.message);
    }
    forgetPendingKnowledgeWrite(pageId);
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }
}

export async function createKnowledgeSuggestion(pageId: KnowledgePageId, content: string, user: SessionUser) {
  if (hasSupabaseConfig && supabase) {
    const { error } = await supabase.from("knowledge_suggestions").insert({
      page_id: pageId,
      content,
      author_id: user.id,
      author_name: user.name
    });
    if (error) {
      throw new Error(error.message);
    }
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }

  const data = loadData();
  data.knowledgeSuggestions.unshift({
    id: id("suggestion"),
    pageId,
    content,
    authorId: user.id,
    authorName: user.name,
    createdAt: now()
  });
  saveData(data);
}

export async function deleteKnowledgeSuggestion(suggestionId: string) {
  if (hasSupabaseConfig && supabase) {
    const { error } = await supabase.from("knowledge_suggestions").delete().eq("id", suggestionId);
    if (error) {
      throw new Error(error.message);
    }
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }

  const data = loadData();
  data.knowledgeSuggestions = data.knowledgeSuggestions.filter((item) => item.id !== suggestionId);
  saveData(data);
}

export async function acceptKnowledgeSuggestion(suggestionId: string, user?: SessionUser | null) {
  if (hasSupabaseConfig && supabase) {
    const response = await fetch("/api/admin/knowledge-suggestions/accept", {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({ suggestionId, editorName: user?.name })
    });
    if (!response.ok) throw new Error(await readApiError(response, "Vorschlag konnte nicht übernommen werden."));
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }

  const data = loadData();
  const suggestion = data.knowledgeSuggestions.find((item) => item.id === suggestionId);
  if (!suggestion) {
    return;
  }

  const page = data.knowledgePages.find((item) => item.id === suggestion.pageId);
  if (!page) {
    return;
  }

  page.content = [page.content, suggestion.content].filter((content) => content.trim()).join("<p><br></p>");
  page.updatedAt = now();
  page.updatedBy = user?.name;
  data.knowledgeSuggestions = data.knowledgeSuggestions.filter((item) => item.id !== suggestionId);
  saveData(data);
}

export async function createProfile(name: string, email: string, role: UserRole = "technician") {
  if (hasSupabaseConfig && supabase) {
    const response = await fetch("/api/admin/profiles", {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({ name, email, role })
    });
    if (!response.ok) {
      throw new Error(await readApiError(response, "Profil konnte nicht erstellt werden."));
    }
    const body = (await response.json()) as { profile: Profile };
    window.dispatchEvent(new Event("ak-motion-data"));
    return body.profile;
  }

  const data = loadData();
  const profile: Profile = {
    id: id("profile"),
    name,
    email: email.trim().toLowerCase(),
    avatarUrl: "",
    phone: "",
    role,
    createdAt: now()
  };
  data.profiles.push(profile);
  savePassword(profile.email, "technik123");
  saveData(data);
  return profile;
}

export async function createAnnouncement(title: string, body: string, user: SessionUser) {
  if (hasSupabaseConfig && supabase) {
    const { error } = await supabase.from("announcements").insert({
      body: body.trim(),
      created_by: user.id,
      title: title.trim()
    });
    if (error) throw new Error(error.message);
    await broadcastRemoteDataChange("announcement-created");
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }

  const data = loadData();
  const announcement: Announcement = {
    body: body.trim(),
    createdAt: now(),
    createdBy: user.id,
    id: id("announcement"),
    title: title.trim()
  };
  data.announcements.unshift(announcement);
  saveData(data);
}

export async function deleteAnnouncement(announcementId: string) {
  if (hasSupabaseConfig && supabase) {
    const { error } = await supabase.from("announcements").delete().eq("id", announcementId);
    if (error) throw new Error(error.message);
    await broadcastRemoteDataChange("announcement-deleted");
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }

  const data = loadData();
  data.announcements = data.announcements.filter((announcement) => announcement.id !== announcementId);
  saveData(data);
}

export async function loadChatConversations(profileId: string): Promise<ChatConversation[]> {
  if (!hasSupabaseConfig || !supabase) {
    const memberIds = loadData().profiles.map((profile) => profile.id);
    const createdAt = "2026-01-01T00:00:00.000Z";
    return [
      { id: "00000000-0000-0000-0000-000000000001", name: "Teamchat", description: "Der gemeinsame Chat für das gesamte Technik-Team.", kind: "group", memberIds, createdAt, unreadCount: 0 }
    ];
  }
  const [conversationResult, memberResult, messageResult, receiptResult] = await Promise.all([
    supabase.from("chat_conversations").select("id, name, description, image_url, kind, created_by, created_at").order("created_at"),
    supabase.from("chat_conversation_members").select("conversation_id, profile_id, cleared_at"),
    supabase.from("chat_messages").select("id, conversation_id, author_id, body, attachments, created_at").order("created_at", { ascending: false }).limit(500),
    supabase.from("chat_read_receipts").select("conversation_id, message_id").eq("profile_id", profileId)
  ]);
  if (conversationResult.error) throw new Error(conversationResult.error.message);
  if (memberResult.error) throw new Error(memberResult.error.message);
  if (messageResult.error) throw new Error(messageResult.error.message);
  const receiptByConversation = new Map((receiptResult.data ?? []).map((receipt) => [receipt.conversation_id, receipt.message_id]));
  const messageById = new Map((messageResult.data ?? []).map((message) => [message.id, message]));
  return (conversationResult.data ?? []).map((conversation) => {
    const clearedAt = (memberResult.data ?? []).find((member) => member.conversation_id === conversation.id && member.profile_id === profileId)?.cleared_at ?? undefined;
    const messages = (messageResult.data ?? []).filter((message) => message.conversation_id === conversation.id && (!clearedAt || new Date(message.created_at).getTime() > new Date(clearedAt).getTime()));
    const last = messages[0];
    const readMessage = messageById.get(receiptByConversation.get(conversation.id) ?? "");
    const readAt = readMessage ? new Date(readMessage.created_at).getTime() : 0;
    return {
      id: conversation.id,
      name: conversation.name,
      description: conversation.description ?? "",
      imageUrl: conversation.image_url ?? undefined,
      kind: conversation.kind === "direct" ? "direct" : "group",
      memberIds: (memberResult.data ?? []).filter((member) => member.conversation_id === conversation.id).map((member) => member.profile_id),
      createdBy: conversation.created_by ?? undefined,
      createdAt: conversation.created_at,
      clearedAt,
      lastMessage: last ? {
        id: last.id,
        authorId: last.author_id,
        body: last.body,
        attachmentCount: attachmentFiles(last.attachments).length
      } : undefined,
      unreadCount: messages.filter((message) => message.author_id !== profileId && new Date(message.created_at).getTime() > readAt).length
    } satisfies ChatConversation;
  }).sort((left, right) => {
    const leftLast = left.lastMessage ? (messageById.get(left.lastMessage.id)?.created_at ?? left.createdAt) : left.createdAt;
    const rightLast = right.lastMessage ? (messageById.get(right.lastMessage.id)?.created_at ?? right.createdAt) : right.createdAt;
    return new Date(rightLast).getTime() - new Date(leftLast).getTime();
  });
}

export async function loadChatUnreadCount(profileId: string) {
  try {
    const conversations = await loadChatConversations(profileId);
    return conversations.reduce((sum, conversation) => sum + conversation.unreadCount, 0);
  } catch {
    return 0;
  }
}

export async function loadChatMessages(conversationId: string, limit = 120, clearedAt?: string): Promise<ChatMessage[]> {
  if (!hasSupabaseConfig || !supabase) return [];
  let messageQuery = supabase.from("chat_messages").select("id, conversation_id, author_id, body, attachments, reply_to_message_id, edited_at, pinned_at, pinned_by, created_at").eq("conversation_id", conversationId).order("created_at", { ascending: false }).limit(limit);
  if (clearedAt) messageQuery = messageQuery.gt("created_at", clearedAt);
  const [messageResult, pollResult, optionResult, voteResult, reactionResult, systemResult] = await Promise.all([
    messageQuery,
    supabase.from("chat_polls").select("message_id, question, allow_multiple"),
    supabase.from("chat_poll_options").select("id, poll_id, label, position").order("position"),
    supabase.from("chat_poll_votes").select("poll_id, option_id, profile_id"),
    supabase.from("chat_message_reactions").select("message_id, profile_id, emoji"),
    supabase.from("chat_messages").select("id, system_event").eq("conversation_id", conversationId).order("created_at", { ascending: false }).limit(limit)
  ]);
  if (messageResult.error) throw new Error(messageResult.error.message);
  const pollsAvailable = !pollResult.error && !optionResult.error && !voteResult.error;
  const pollByMessage = new Map<string, ChatPoll>();
  if (pollsAvailable) {
    for (const poll of pollResult.data ?? []) {
      pollByMessage.set(poll.message_id, {
        allowMultiple: poll.allow_multiple,
        options: (optionResult.data ?? []).filter((option) => option.poll_id === poll.message_id).map((option) => ({
          id: option.id,
          label: option.label,
          voterIds: (voteResult.data ?? []).filter((vote) => vote.option_id === option.id).map((vote) => vote.profile_id)
        })),
        question: poll.question
      });
    }
  }
  const rawById = new Map((messageResult.data ?? []).map((message) => [message.id, message]));
  // Keep normal chats available while the NAS migration is being installed.
  const systemById = new Map((systemResult.error ? [] : systemResult.data ?? []).map((message) => [message.id, message.system_event]));
  return (messageResult.data ?? []).reverse().map((message) => ({
    id: message.id,
    conversationId: message.conversation_id,
    authorId: message.author_id,
    body: message.body,
    attachments: attachmentFiles(message.attachments),
    systemEvent: systemById.get(message.id)?.type === "xp_gift" ? systemById.get(message.id) : undefined,
    poll: pollByMessage.get(message.id),
    reactions: Array.from(new Set((reactionResult.data ?? []).filter((reaction) => reaction.message_id === message.id).map((reaction) => reaction.emoji))).map((emoji) => ({
      emoji,
      profileIds: (reactionResult.data ?? []).filter((reaction) => reaction.message_id === message.id && reaction.emoji === emoji).map((reaction) => reaction.profile_id)
    })),
    replyTo: message.reply_to_message_id && rawById.get(message.reply_to_message_id) ? {
      id: message.reply_to_message_id,
      authorId: rawById.get(message.reply_to_message_id)!.author_id,
      body: rawById.get(message.reply_to_message_id)!.body,
      attachmentCount: attachmentFiles(rawById.get(message.reply_to_message_id)!.attachments).length
    } : undefined,
    editedAt: message.edited_at ?? undefined,
    pinnedAt: message.pinned_at ?? undefined,
    pinnedBy: message.pinned_by ?? undefined,
    createdAt: message.created_at
  }));
}

export async function loadChatReadReceipts(conversationId: string): Promise<ChatReadReceipt[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from("chat_read_receipts").select("conversation_id, profile_id, message_id, read_at").eq("conversation_id", conversationId);
  if (error) throw new Error(error.message);
  return (data ?? []).map((receipt) => ({
    conversationId: receipt.conversation_id,
    profileId: receipt.profile_id,
    messageId: receipt.message_id,
    readAt: receipt.read_at
  }));
}

export async function markChatRead(profileId: string, conversationId: string, messageId: string) {
  if (!supabase) return;
  const { error } = await supabase.from("chat_read_receipts").upsert(
    { profile_id: profileId, conversation_id: conversationId, message_id: messageId, read_at: now() },
    { onConflict: "conversation_id,profile_id" }
  );
  if (error) throw new Error(error.message);
}

export async function clearDirectChatHistory(conversationId: string) {
  if (!supabase) throw new Error("Chats benötigen die Supabase-Verbindung.");
  const { error } = await supabase.rpc("clear_direct_chat_history", { conversation_uuid: conversationId });
  if (error) throw new Error(error.message);
}

export async function leaveChatConversation(conversationId: string) {
  if (!supabase) throw new Error("Chats benötigen die Supabase-Verbindung.");
  const { error } = await supabase.rpc("leave_chat_conversation", { conversation_uuid: conversationId });
  if (error) throw new Error(error.message);
}

export async function sendChatMessage(authorId: string, conversationId: string, body: string, attachments: AttachmentFile[], replyToMessageId?: string) {
  if (!supabase) throw new Error("Der Teamchat benötigt die Supabase-Verbindung.");
  const { data: message, error } = await supabase.from("chat_messages").insert({
    author_id: authorId,
    conversation_id: conversationId,
    body: body.trim(),
    attachments,
    reply_to_message_id: replyToMessageId ?? null
  }).select("id").single();
  if (error) throw new Error(error.message);
  return notifyChatDelivery(message.id);
}

export async function sendChatPoll(authorId: string, conversationId: string, question: string, labels: string[], allowMultiple: boolean) {
  if (!supabase) throw new Error("Umfragen benötigen die Supabase-Verbindung.");
  const cleanQuestion = question.trim();
  const cleanLabels = labels.map((label) => label.trim()).filter(Boolean);
  const { data: message, error: messageError } = await supabase.from("chat_messages").insert({
    author_id: authorId,
    conversation_id: conversationId,
    body: `Umfrage: ${cleanQuestion}`,
    attachments: []
  }).select("id").single();
  if (messageError) throw new Error(messageError.message);
  const { error: pollError } = await supabase.from("chat_polls").insert({
    message_id: message.id,
    question: cleanQuestion,
    allow_multiple: allowMultiple
  });
  if (pollError) {
    await supabase.from("chat_messages").delete().eq("id", message.id);
    throw new Error(pollError.message);
  }
  const { error: optionError } = await supabase.from("chat_poll_options").insert(
    cleanLabels.map((label, position) => ({ poll_id: message.id, label, position }))
  );
  if (optionError) {
    await supabase.from("chat_messages").delete().eq("id", message.id);
    throw new Error(optionError.message);
  }
  return notifyChatDelivery(message.id);
}

export async function voteChatPoll(pollId: string, optionId: string, profileId: string, allowMultiple: boolean, selected: boolean) {
  if (!supabase) return;
  if (!allowMultiple) {
    const { error: clearError } = await supabase.from("chat_poll_votes").delete().eq("poll_id", pollId).eq("profile_id", profileId);
    if (clearError) throw new Error(clearError.message);
  } else if (selected) {
    const { error } = await supabase.from("chat_poll_votes").delete().eq("option_id", optionId).eq("profile_id", profileId);
    if (error) throw new Error(error.message);
    return;
  }
  const { error } = await supabase.from("chat_poll_votes").upsert(
    { poll_id: pollId, option_id: optionId, profile_id: profileId },
    { onConflict: "option_id,profile_id" }
  );
  if (error) throw new Error(error.message);
}

async function notifyChatDelivery(messageId: string) {
  const [pushWarning, emailWarning] = await Promise.all([notifyChatSubscribers(messageId), notifyChatByEmail(messageId)]);
  return [pushWarning, emailWarning].filter(Boolean).join(" ");
}

async function postChatNotification(path: string, messageId: string) {
  const send = (headers: Record<string, string>) => fetch(path, {
    method: "POST", headers, body: JSON.stringify({ messageId }), keepalive: true
  });
  let response = await send(await authHeaders());
  if (response.status === 401 && supabase) {
    const { data, error } = await supabase.auth.refreshSession();
    if (!error && data.session?.access_token) {
      response = await send({ Authorization: `Bearer ${data.session.access_token}`, "Content-Type": "application/json" });
    }
  }
  return response;
}

async function notifyChatSubscribers(messageId: string): Promise<string> {
  try {
    const response = await postChatNotification("/api/push/chat", messageId);
    const result = await response.json().catch(() => ({})) as { configured?: boolean; failed?: number; error?: string };
    if (!response.ok || result.configured === false || result.failed) {
      console.warn("Chat-Push konnte nicht vollständig zugestellt werden:", response.status, result);
      if (result.configured === false) return "Gerätehinweise sind auf dem Server noch nicht eingerichtet.";
      if (!response.ok) return `Gerätehinweise konnten nicht verschickt werden (${result.error ?? `HTTP ${response.status}`}).`;
      return `${result.failed} Gerätehinweis(e) konnten nicht zugestellt werden.`;
    }
  } catch (error) {
    console.warn("Chat-Push konnte nicht ausgelöst werden:", error);
    return "Gerätehinweise konnten nicht ausgelöst werden.";
  }
  return "";
}

async function notifyChatByEmail(messageId: string): Promise<string> {
  try {
    const response = await postChatNotification("/api/email/chat", messageId);
    const result = await response.json().catch(() => ({})) as { configured?: boolean; error?: string };
    if (!response.ok || result.configured === false) {
      console.warn("Chat-E-Mail konnte nicht ausgelöst werden:", response.status, result.error ?? "Versand nicht konfiguriert");
      if (result.configured === false) return "E-Mail-Versand ist auf dem Server noch nicht eingerichtet.";
      return `E-Mail-Benachrichtigung fehlgeschlagen (${result.error ?? `HTTP ${response.status}`}).`;
    }
  } catch (error) {
    console.warn("Chat-E-Mail konnte nicht ausgelöst werden:", error);
    return "E-Mail-Benachrichtigung konnte nicht ausgelöst werden.";
  }
  return "";
}

export async function deleteChatMessage(messageId: string) {
  if (!supabase) return;
  const { error } = await supabase.from("chat_messages").delete().eq("id", messageId);
  if (error) throw new Error(error.message);
}

export async function updateChatMessage(messageId: string, body: string) {
  if (!supabase) return;
  const { error } = await supabase.from("chat_messages").update({ body: body.trim(), edited_at: now() }).eq("id", messageId);
  if (error) throw new Error(error.message);
}

export async function toggleChatMessagePin(messageId: string, pinned: boolean) {
  if (!supabase) return;
  const { error } = await supabase.rpc("set_chat_message_pin", { message_uuid: messageId, should_pin: pinned });
  if (error) throw new Error(error.message);
}

export async function toggleChatReaction(messageId: string, profileId: string, emoji: string, selected: boolean) {
  if (!supabase) return;
  if (selected) {
    const { error } = await supabase.from("chat_message_reactions").delete().eq("message_id", messageId).eq("profile_id", profileId).eq("emoji", emoji);
    if (error) throw new Error(error.message);
    return;
  }
  const { error } = await supabase.from("chat_message_reactions").insert({ message_id: messageId, profile_id: profileId, emoji });
  if (error) throw new Error(error.message);
}

export async function forwardChatMessage(authorId: string, targetConversationId: string, message: ChatMessage) {
  const prefix = message.body ? `Weitergeleitet\n${message.body}` : "Weitergeleitet";
  await sendChatMessage(authorId, targetConversationId, prefix, message.attachments);
}

export async function createChatConversation(authorId: string, name: string, description: string, kind: "group" | "direct", memberIds: string[], imageUrl?: string) {
  if (!supabase) throw new Error("Chats benötigen die Supabase-Verbindung.");
  const { data: conversationId, error } = await supabase.rpc("create_chat_conversation", {
    conversation_name: name.trim(),
    conversation_description: description.trim(),
    conversation_kind: kind,
    conversation_image_url: imageUrl || null,
    member_profile_ids: memberIds
  });
  if (error) throw new Error(error.message);
  return conversationId as string;
}

export async function updateChatConversation(conversationId: string, patch: { name?: string; description?: string; imageUrl?: string; memberIds?: string[] }) {
  if (!supabase) return;
  const values: Record<string, unknown> = { updated_at: now() };
  if (patch.name !== undefined) values.name = patch.name.trim();
  if (patch.description !== undefined) values.description = patch.description.trim();
  if (patch.imageUrl !== undefined) values.image_url = patch.imageUrl || null;
  const { error } = await supabase.from("chat_conversations").update(values).eq("id", conversationId).select("id").single();
  if (error) throw new Error(error.message);
  if (patch.memberIds) {
    const { data: existing, error: existingError } = await supabase.from("chat_conversation_members").select("profile_id").eq("conversation_id", conversationId);
    if (existingError) throw new Error(existingError.message);
    const current = new Set((existing ?? []).map((member) => member.profile_id));
    const next = new Set(patch.memberIds);
    const remove = [...current].filter((profileId) => !next.has(profileId));
    const add = [...next].filter((profileId) => !current.has(profileId));
    if (remove.length) {
      const { error: removeError } = await supabase.from("chat_conversation_members").delete().eq("conversation_id", conversationId).in("profile_id", remove);
      if (removeError) throw new Error(removeError.message);
    }
    if (add.length) {
      const { error: addError } = await supabase.from("chat_conversation_members").insert(add.map((profileId) => ({ conversation_id: conversationId, profile_id: profileId })));
      if (addError) throw new Error(addError.message);
    }
  }
}

export async function grantXp(profileId: string, amount: number, reason: string, createdBy: string) {
  if (!supabase) throw new Error("XP können nur mit der Supabase-Verbindung vergeben werden.");
  if (!Number.isFinite(amount) || Math.round(amount) < 1 || Math.round(amount) > 10000) throw new Error("Bitte vergib zwischen 1 und 10.000 Punkten.");
  if (!reason.trim() || reason.trim().startsWith("quest:")) throw new Error("Bitte gib einen eigenen Grund für das Punktegeschenk an.");
  const { data: awardId, error } = await supabase.rpc("grant_xp_gift", { recipient_id: profileId, points: Math.round(amount), gift_reason: reason.trim() });
  if (error) throw new Error(["PGRST202", "42883"].includes(error.code)
    ? "Punkte wurden nicht vergeben. Bitte zuerst die aktualisierte Migration 20261112120000_xp_gift_chat_notices.sql auf dem NAS einspielen."
    : `Punkte wurden nicht vergeben: ${error.message}`);
  window.dispatchEvent(new Event("ak-motion-data"));
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw new Error("Keine Sitzung");
    const response = await fetch("/api/push/xp-gift", { method: "POST", headers: { Authorization: `Bearer ${data.session.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify({ awardId }) });
    const result = await response.json();
    if (!response.ok || result.configured === false || result.failed) throw new Error("Hinweisversand fehlgeschlagen");
  } catch {
    return "Punkte und Chatkarte wurden gespeichert. Der Gerätehinweis konnte nicht bestätigt werden. Bitte die Punkte nicht erneut vergeben.";
  }
}

export async function ratePreparation(eventId: string, ratedBy: string, stars: number) {
  if (!supabase) return;
  const { error } = await supabase.from("event_preparation_ratings").upsert(
    {
      event_id: eventId,
      rated_by: ratedBy,
      stars: Math.max(1, Math.min(5, Math.round(stars))),
      updated_at: now()
    },
    { onConflict: "event_id,rated_by" }
  );
  if (error) throw new Error(error.message);
  window.dispatchEvent(new Event("ak-motion-data"));
}

export async function updateLandingContent(patch: LandingContent) {
  if (hasSupabaseConfig && supabase) {
    const { error } = await supabase.from("landing_content").upsert({
      id: true,
      hero_title: patch.heroTitle,
      hero_text: patch.heroText,
      join_title: patch.joinTitle,
      join_text: patch.joinText,
      event_images: patch.eventImages,
      team_image: patch.teamImage,
      team_names: patch.teamNames,
      impressions: patch.impressions,
      content_settings: landingContentSettings(patch),
      updated_at: now()
    });
    if (error) {
      throw new Error(error.message);
    }
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }

  const data = loadData();
  data.landingContent = normalizeLandingContent(patch);
  saveData(data);
}

export async function updateProfileRole(profileId: string, role: UserRole) {
  if (hasSupabaseConfig && supabase) {
    const { error } = await supabase.from("profiles").update({ role }).eq("id", profileId);
    if (error) {
      throw new Error(error.message);
    }
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }

  const data = loadData();
  const profile = data.profiles.find((item) => item.id === profileId);
  if (!profile) {
    return;
  }

  profile.role = role;
  saveData(data);

  const session = getSession();
  if (session?.id === profileId) {
    saveSession({ ...session, role });
  }
}

export async function deleteProfile(profileId: string) {
  if (hasSupabaseConfig && supabase) {
    const response = await fetch(`/api/admin/profiles/${profileId}`, {
      method: "DELETE",
      headers: await authHeaders()
    });
    if (!response.ok) {
      throw new Error(await readApiError(response, "Profil konnte nicht gelöscht werden."));
    }
    window.dispatchEvent(new Event("ak-motion-data"));
    return;
  }

  const data = loadData();
  const profile = data.profiles.find((item) => item.id === profileId);
  if (!profile) {
    return;
  }

  data.profiles = data.profiles.filter((item) => item.id !== profileId);
  data.availability = data.availability.filter((item) => item.profileId !== profileId);
  data.assignments = data.assignments.filter((item) => item.profileId !== profileId);
  data.attendance = data.attendance.filter((item) => item.profileId !== profileId);
  deletePassword(profile.email);
  saveData(data);

  const session = getSession();
  if (session?.id === profileId) {
    saveSession(null);
  }
}
