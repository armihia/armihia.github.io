import test from "node:test";
import assert from "node:assert/strict";
import { coverPhotos } from "../js/photo-viewer.js";
import { featuredPhotos, photosWithImages } from "../js/photos.js";

test("cover order, gallery order and featured photographs are independent", () => {
  const photos = [
    { image: "first.jpg", featured: true, coverOrder: 5 },
    { image: "second.jpg", featured: true },
    { image: "third.jpg", featured: false, coverOrder: 1 },
    { image: "fourth.jpg", featured: true, coverOrder: 1 },
    { image: "fifth.jpg", featured: true },
  ];
  const gallery = photosWithImages(photos);
  assert.deepEqual(coverPhotos(gallery).map(p => p.image), ["third.jpg", "fourth.jpg", "first.jpg"]);
  assert.deepEqual(featuredPhotos(gallery), photos.slice(0, 2).concat(photos[3]));
  assert.deepEqual(gallery, photos);
});

test("removing the last cover leaves the selected gallery photos intact", () => {
  const photos = photosWithImages([
    { image: "first.jpg", featured: true },
    { image: "second.jpg", coverOrder: 0 },
    { image: "third.jpg", coverOrder: -1 },
    { image: "fourth.jpg", coverOrder: 1.5 },
    { image: "", coverOrder: 1 },
  ]);
  assert.deepEqual(coverPhotos(photos), []);
  assert.equal(featuredPhotos(photos)[0].image, "first.jpg");
});
