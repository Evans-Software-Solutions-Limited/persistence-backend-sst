import { ChatInboxContainer } from "@/ui/containers/ChatInboxContainer";

/**
 * Messages tab — coach mode only (PER-129 K shell; chat PER-136, canvas
 * C6c). Hidden (href: null) in athlete mode.
 */
export default function MessagesTab() {
  return <ChatInboxContainer />;
}
