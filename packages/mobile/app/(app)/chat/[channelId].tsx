import { ChatThreadContainer } from "@/ui/containers/ChatThreadContainer";

/**
 * `/chat/[channelId]` — one coach–client conversation (PER-136, canvas C6d /
 * C3.6b). Opened from the coach inbox, a client's Messages tab, the athlete
 * Coach tab, or a message push.
 */
export default function ChatThreadScreen() {
  return <ChatThreadContainer />;
}
