import { FoodMarketPresenter } from "@/ui/presenters/FoodMarketPresenter";
import { LanguagePresenter } from "@/ui/presenters/LanguagePresenter";
import type { Scene } from ".";

const noop = () => undefined;

export const settingsScenes: Record<string, Scene> = {
  language: {
    render: () => (
      <LanguagePresenter
        languages={["en", "de"]}
        selected="en"
        onChoose={noop}
        switched={false}
        offline={false}
        toast={null}
        onBack={noop}
      />
    ),
  },
  "language-offline": {
    coach: true,
    render: () => (
      <LanguagePresenter
        languages={["en", "de"]}
        selected="de"
        onChoose={noop}
        switched
        offline
        toast="Language changed"
        onBack={noop}
      />
    ),
  },
  country: {
    render: () => (
      <FoodMarketPresenter
        markets={["en-GB", "de-DE"]}
        selected="de-DE"
        onChoose={noop}
        waiting={null}
        toast={null}
        onBack={noop}
      />
    ),
  },
};
