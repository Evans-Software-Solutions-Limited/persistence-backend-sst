import {
  ActionsSheetPresenter,
  ConfirmSheetPresenter,
  PickerSheetPresenter,
  SendPlanSheetPresenter,
} from "../CoachPlanSheets";
import {
  darkColoursIn,
  renderInLight,
} from "../../../../../__tests__/test-utils";

const noop = () => undefined;

describe("coach plan sheets in light", () => {
  it.each([
    [
      "send",
      <SendPlanSheetPresenter
        key="send"
        visible
        mode="send"
        planName="Lean bulk"
        versusTarget="2,476 / 2,500"
        clientFirst="Sam"
        chooseClientLabel="Sam Lee"
        onChooseClient={noop}
        note=""
        noteError="Too long"
        busy={false}
        online={false}
        error="Failed"
        canSubmit
        onNote={noop}
        onSubmit={noop}
        onClose={noop}
      />,
    ],
    [
      "actions",
      <ActionsSheetPresenter
        key="actions"
        visible
        title="Lean bulk"
        actions={[
          { key: "edit", title: "Edit", subtitle: "For Sam" },
          { key: "remove", title: "Remove", danger: true },
        ]}
        onAction={noop}
        onClose={noop}
      />,
    ],
    [
      "confirm",
      <ConfirmSheetPresenter
        key="confirm"
        visible
        title="Remove?"
        body="Sam will no longer see it."
        confirmLabel="Remove"
        busy={false}
        onConfirm={noop}
        onClose={noop}
      />,
    ],
    [
      "picker",
      <PickerSheetPresenter
        key="picker"
        visible
        title="Choose"
        empty="None"
        selectedId="a"
        options={[{ id: "a", title: "Lean bulk", right: "2,500" }]}
        onPick={noop}
        onClose={noop}
      />,
    ],
  ])("the %s sheet draws no dark-only colour", (_name, sheet) => {
    expect(darkColoursIn(renderInLight(sheet))).toEqual([]);
  });
});
