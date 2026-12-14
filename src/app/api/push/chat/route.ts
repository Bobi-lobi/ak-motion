import { readableReferences } from "@/lib/chat-completion";
import { NextResponse } from "next/server";
import webpush from "web-push";
import { requireUserFromRequest, supabaseAdmin } from "@/lib/supabase-admin";

export async function POST(request: Request) {
  try {
    const user = await requireUserFromRequest(request);
    const { messageId } = (await request.json()) as { messageId?: string };
    if (!messageId) return NextResponse.json({ error: "Nachricht fehlt." }, { status: 400 });
    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT ?? "mailto:admin@simonpaulitsch.de";
    if (!publicKey || !privateKey) {
      console.error("Chat-Push: VAPID-Konfiguration fehlt", { messageId, hasPublicKey: Boolean(publicKey), hasPrivateKey: Boolean(privateKey) });
      return NextResponse.json({ configured: false, sent: 0 });
    }

    const [{ data: message, error: messageError }, { data: profile, error: profileError }] = await Promise.all([
      supabaseAdmin!.from("chat_messages").select("id, author_id, conversation_id, body, attachments, chat_conversations(name)").eq("id", messageId).maybeSingle(),
      supabaseAdmin!.from("profiles").select("name").eq("id", user.id).maybeSingle()
    ]);
    if (messageError) {
      console.error("Chat-Push: Nachricht konnte nicht gelesen werden:", messageError);
      return NextResponse.json({ error: messageError.code === "42501"
        ? "Der Server hat noch keinen Zugriff auf Chatnachrichten. Bitte die Migration 20260927200000_chat_notification_service_role_access.sql auf dem NAS ausführen."
        : `Die Chatnachricht konnte nicht geprüft werden (${messageError.code}).` }, { status: 503 });
    }
    if (!message || message.author_id !== user.id) return NextResponse.json({ error: "Nachricht wurde nicht gefunden." }, { status: 404 });
    if (profileError) throw profileError;
    const { data: members, error: memberError } = await supabaseAdmin!.from("chat_conversation_members").select("profile_id").eq("conversation_id", message.conversation_id).neq("profile_id", user.id);
    if (memberError) throw memberError;
    const memberIds = (members ?? []).map((member) => member.profile_id);
    const { data: subscriptions, error: subscriptionError } = memberIds.length
      ? await supabaseAdmin!.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("chat_messages_enabled", true).in("profile_id", memberIds)
      : { data: [], error: null };
    if (subscriptionError) throw subscriptionError;
    if (!subscriptions?.length && memberIds.length) console.info("Chat-Push: keine registrierten Empfängergeräte", { messageId, members: memberIds.length });

    webpush.setVapidDetails(subject, publicKey, privateKey);
    const attachments = Array.isArray(message.attachments) ? message.attachments : [];
    const relatedConversation = message.chat_conversations as unknown as { name?: string } | { name?: string }[] | null;
    const conversationName = (Array.isArray(relatedConversation) ? relatedConversation[0]?.name : relatedConversation?.name) ?? "Chat";
    const payload = JSON.stringify({
      body: readableReferences(message.body ?? "").trim() || (attachments.length ? "Hat ein Bild oder eine Datei gesendet." : "Neue Nachricht"),
      href: "/chat",
      icon: "/ak-motion-logo.png",
      tag: `chat:${message.id}`,
      title: `${profile?.name ?? "Ein Teammitglied"} · ${conversationName}`
    });
    const results = await Promise.allSettled((subscriptions ?? []).map(async (subscription) => {
      try {
        await webpush.sendNotification({ endpoint: subscription.endpoint, keys: { auth: subscription.auth, p256dh: subscription.p256dh } }, payload);
        return true;
      } catch (error) {
        const statusCode = typeof error === "object" && error && "statusCode" in error ? Number(error.statusCode) : 0;
        if (statusCode === 404 || statusCode === 410) {
          await supabaseAdmin!.from("push_subscriptions").delete().eq("id", subscription.id);
          return false;
        }
        console.error("Chat-Push-Zustellung fehlgeschlagen:", statusCode || "unbekannter Fehler");
        throw error;
      }
    }));
    const sent = results.filter((result) => result.status === "fulfilled" && result.value).length;
    console.info("Chat-Push: Versand abgeschlossen", { messageId, sent, failed: results.length - sent });
    return NextResponse.json({ configured: true, sent, failed: results.length - sent });
  } catch (error) {
    if (error instanceof Response) return error;
    return NextResponse.json({ error: error instanceof Error ? error.message : "Push-Nachricht fehlgeschlagen." }, { status: 500 });
  }
}
