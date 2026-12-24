import { renderHook } from "@testing-library/react-native";

import { PROFILE_PAGE_FIXTURE } from "@/adapters/api/__tests__/fixtures/profile-page.fixture";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { chooseMarket } from "@/application/foodMarket";
import { useAdapters } from "../useAdapters";
import { useAuth } from "../useAuth";
import { useSavedFoodMarket } from "../useSavedFoodMarket";

jest.mock("../useAdapters");
jest.mock("../useAuth");

it("follows the signed-in person's own choice, and shows the UK until there is one", () => {
  const storage = new InMemoryStorageAdapter();
  for (const id of ["user-1", "user-2"])
    storage.cacheProfilePage(id, PROFILE_PAGE_FIXTURE);
  (useAdapters as jest.Mock).mockReturnValue({ storage });
  const signIn = (userId: string | null) =>
    (useAuth as jest.Mock).mockReturnValue({ session: userId && { userId } });

  signIn("user-1");
  const { result, rerender } = renderHook(() => useSavedFoodMarket(true));
  expect(result.current).toBe("en-GB");
  chooseMarket(storage, "user-1", "de-DE");
  rerender({});
  expect(result.current).toBe("de-DE");

  signIn("user-2");
  rerender({});
  expect(result.current).toBe("en-GB");
  signIn(null);
  rerender({});
  expect(result.current).toBe("en-GB");
});
