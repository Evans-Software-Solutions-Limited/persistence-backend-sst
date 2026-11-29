import type { ReactNode } from "react";
import { View } from "@tamagui/core";
import { Btn } from "@/ui/components/foundation/Btn";
import { FrameSlot } from "@/ui/presenters/coach/FrameSlot";

/**
 * PER-151: what other tickets put in an expanded client row (C8c). Each
 * slot is optional; an empty one shows a dashed placeholder naming its
 * ticket. A filled slot replaces the placeholder, heading included.
 */
export type ClientRowSlots = {
  /** PER-128: the AI weekly summary (headline and area lines). */
  aiSummary?: ReactNode;
  /** PER-142: the small Worked map, top muscles, "+N more" and PRs. */
  muscles?: ReactNode;
};

/** C8c expanded row: AI summary, then muscles, then Open. */
export function ClientRowArea({
  clientId,
  name,
  slots = {},
  onOpen,
}: {
  clientId: string;
  name: string;
  slots?: ClientRowSlots;
  onOpen: (id: string) => void;
}) {
  const first = name.trim().split(/\s+/)[0] || "client";
  return (
    <View gap={12} testID={`client-row-area-${clientId}`}>
      <FrameSlot
        id={`row-ai-summary-${clientId}`}
        title="AI weekly summary"
        ticket="PER-128"
        content={slots.aiSummary}
      />
      <FrameSlot
        id={`row-muscles-${clientId}`}
        title="Muscles hit · last 7 days"
        ticket="PER-142"
        content={slots.muscles}
      />
      <Btn
        variant="filled"
        tone="trainer"
        size="sm"
        full
        onPress={() => onOpen(clientId)}
        testID={`client-row-open-${clientId}`}
      >
        {`Open ${first}`}
      </Btn>
    </View>
  );
}
