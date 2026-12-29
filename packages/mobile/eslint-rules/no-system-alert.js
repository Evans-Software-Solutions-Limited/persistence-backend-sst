// Custom ESLint rule: no-system-alert (PER-266, Part B)
//
// The app has one pop-up design, drawn by `showPopUp()` from
// `@/ui/components/foundation`. It takes what `Alert.alert` takes, so the
// system alert is never needed in app code. This rule flags every way of
// reaching it:
//
//   Alert.alert(...)            Alert.prompt(...)
//   const { alert } = Alert;    import { Alert } from "react-native"
//
// The one file that may use it is `popUpQueue.ts`, which falls back to the
// system alert while no `<PopUpHost>` is mounted. Tests are out of scope too:
// both exclusions are applied in .oxlintrc.json.
//
// Apple's and Google's own pop-ups (permissions, purchase sheets) are not
// `Alert`, and are left alone.

const rule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Use showPopUp() from @/ui/components/foundation instead of the system alert.",
    },
    schema: [],
    messages: {
      systemAlert:
        "Use showPopUp() from @/ui/components/foundation. It takes the same title, body and buttons as Alert.alert.",
    },
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        if (node.source.value !== "react-native") return;
        for (const specifier of node.specifiers) {
          if (
            specifier.type === "ImportSpecifier" &&
            specifier.imported &&
            specifier.imported.name === "Alert" &&
            specifier.importKind !== "type"
          ) {
            context.report({ node: specifier, messageId: "systemAlert" });
          }
        }
      },
      // `ReactNative.Alert`, for a namespace or default import.
      MemberExpression(node) {
        if (
          !node.computed &&
          node.property.type === "Identifier" &&
          node.property.name === "Alert" &&
          node.object.type === "Identifier" &&
          /^(RN|ReactNative)$/.test(node.object.name)
        ) {
          context.report({ node, messageId: "systemAlert" });
        }
      },
    };
  },
};

module.exports = {
  rules: {
    "no-system-alert": rule,
  },
};
