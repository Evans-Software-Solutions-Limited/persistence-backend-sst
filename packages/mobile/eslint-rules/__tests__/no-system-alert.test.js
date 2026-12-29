const { RuleTester } = require("eslint");

const plugin = require("../no-system-alert");
const rule = plugin.rules["no-system-alert"];

const ruleTester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: "module",
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

ruleTester.run("no-system-alert", rule, {
  valid: [
    `import { showPopUp } from "@/ui/components/foundation"; showPopUp("Saved");`,
    `import { View, Platform } from "react-native";`,
    // Some other module's Alert (a component, say) is not the system alert.
    `import { Alert } from "./Alert"; const C = () => <Alert />;`,
    // A local of the same name that didn't come from react-native.
    `const Alert = { alert() {} }; Alert.alert("x");`,
  ],
  invalid: [
    {
      code: `import { Alert } from "react-native"; Alert.alert("Saved");`,
      errors: [{ messageId: "systemAlert" }],
    },
    {
      code: `import { View, Alert, Platform } from "react-native";`,
      errors: [{ messageId: "systemAlert" }],
    },
    {
      code: `import { Alert as SystemAlert } from "react-native"; SystemAlert.alert("x");`,
      errors: [{ messageId: "systemAlert" }],
    },
    {
      code: `import * as ReactNative from "react-native"; ReactNative.Alert.alert("x");`,
      errors: [{ messageId: "systemAlert" }],
    },
    {
      code: `import RN from "react-native"; RN.Alert.prompt("x");`,
      errors: [{ messageId: "systemAlert" }],
    },
  ],
});

// RuleTester throws on failure; reaching here means all cases passed.
// eslint-disable-next-line no-console
console.log("no-system-alert RuleTester: all cases passed");
