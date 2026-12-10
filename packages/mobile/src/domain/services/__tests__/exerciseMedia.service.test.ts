import {
  exerciseMedia,
  hasExerciseMedia,
  isImageUrl,
} from "@/domain/services/exerciseMedia.service";

describe("exerciseMedia", () => {
  it("returns nothing when the exercise has no media", () => {
    const media = exerciseMedia({ thumbnailUrl: null, videoUrl: null });
    expect(media).toEqual({ imageUrl: null, videoUrl: null });
    expect(hasExerciseMedia(media)).toBe(false);
  });

  it("ignores blank and non-http URLs", () => {
    expect(
      exerciseMedia({ thumbnailUrl: "   ", videoUrl: "file:///tmp/a.mp4" }),
    ).toEqual({ imageUrl: null, videoUrl: null });
  });

  it("keeps a thumbnail as the inline image and a real video to open", () => {
    const media = exerciseMedia({
      thumbnailUrl: " https://cdn.test/bench.jpg ",
      videoUrl: "https://youtu.be/abc",
    });
    expect(media).toEqual({
      imageUrl: "https://cdn.test/bench.jpg",
      videoUrl: "https://youtu.be/abc",
    });
    expect(hasExerciseMedia(media)).toBe(true);
  });

  it("shows a GIF stored in videoUrl inline instead of the thumbnail", () => {
    expect(
      exerciseMedia({
        thumbnailUrl: "https://cdn.test/still.png",
        videoUrl: "https://cdn.test/demo.GIF?v=2",
      }),
    ).toEqual({ imageUrl: "https://cdn.test/demo.GIF?v=2", videoUrl: null });
  });

  it("counts a video alone as media", () => {
    expect(
      hasExerciseMedia(
        exerciseMedia({ thumbnailUrl: null, videoUrl: "https://v.test/a.mp4" }),
      ),
    ).toBe(true);
  });
});

describe("isImageUrl", () => {
  it.each([
    ["https://x.test/a.gif", true],
    ["https://x.test/a.webp#frag", true],
    ["https://x.test/a.jpeg?w=200", true],
    ["https://x.test/a.mp4", false],
    ["https://x.test/gif/watch", false],
  ])("%s -> %s", (url, expected) => {
    expect(isImageUrl(url)).toBe(expected);
  });
});
