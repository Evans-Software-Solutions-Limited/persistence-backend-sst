import { ownPerson } from "../useOwnPerson";

const profile = (
  fullName: string | null,
  username: string | null,
  avatarUrl: string | null = null,
) => ({ fullName, username, avatarUrl });

it("is the full name, then the username, and never a placeholder word (PER-256)", () => {
  expect(
    ownPerson(profile(" Mia Osei ", "mia", "https://x.test/m.jpg")),
  ).toEqual({ name: "Mia Osei", avatarUrl: "https://x.test/m.jpg" });
  expect(ownPerson(profile("  ", "mia_o"))).toEqual({
    name: "mia_o",
    avatarUrl: null,
  });
  expect(ownPerson(profile(null, " "))).toEqual({ name: "", avatarUrl: null });
  expect(ownPerson(undefined)).toEqual({ name: "", avatarUrl: null });
});
