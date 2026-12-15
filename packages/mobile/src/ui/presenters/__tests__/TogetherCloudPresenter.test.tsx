import { togetherCloudErrorCopy } from "../TogetherCloudPresenter";

it("explains known admission failures without exposing raw server strings", () => {
  expect(togetherCloudErrorCopy()).toBeNull();
  expect(togetherCloudErrorCopy("PAID_REQUIRED")).toMatch(
    /qualifying paid subscription/,
  );
  expect(togetherCloudErrorCopy("SESSION_FULL")).toMatch(/four places/);
  expect(togetherCloudErrorCopy("INVALID_SCHEMA")).toMatch(
    /Continue personally/,
  );
  expect(togetherCloudErrorCopy("join-pending")).toMatch(/host approval/);
  expect(togetherCloudErrorCopy("cloud-join-rejected")).toMatch(/declined/);
  expect(togetherCloudErrorCopy("removed")).toMatch(/removed/);
  expect(togetherCloudErrorCopy("network")).toMatch(/internet/);
  expect(togetherCloudErrorCopy("conflict")).toMatch(/session changed/);
  expect(togetherCloudErrorCopy("unauthorized")).toMatch(/Sign in/);
  expect(togetherCloudErrorCopy("FORBIDDEN")).toMatch(/no longer authorized/);
  expect(togetherCloudErrorCopy("INVITE_EXPIRED")).toMatch(/expired/);
  expect(togetherCloudErrorCopy("NOT_FOUND")).toMatch(/no longer available/);
  expect(togetherCloudErrorCopy("unrecognized-internal-error")).toBeNull();
});
