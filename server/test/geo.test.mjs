// Unit tests for the geofencing helpers — the security-critical logic that
// decides who can book where. These are pure functions, so no database needed.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ringContainsPoint,
  polygonContainsPoint,
  coverageContainsPoint,
  ringAround,
  validateCoverage,
} from "../lib/geo.mjs";

// A unit square ring in [lng, lat]: (73.7,19.9) .. (73.8,20.0)
const SQUARE = [
  [73.7, 19.9],
  [73.8, 19.9],
  [73.8, 20.0],
  [73.7, 20.0],
  [73.7, 19.9],
];
const SQUARE_POLYGON = { type: "Polygon", coordinates: [SQUARE] };

describe("ringContainsPoint", () => {
  it("returns true for a point inside", () => {
    assert.equal(ringContainsPoint(SQUARE, 19.95, 73.75), true);
  });
  it("returns false for a point outside", () => {
    assert.equal(ringContainsPoint(SQUARE, 19.5, 73.75), false);
    assert.equal(ringContainsPoint(SQUARE, 20.5, 73.75), false);
    assert.equal(ringContainsPoint(SQUARE, 19.95, 73.9), false);
  });
  it("rejects degenerate / non-numeric rings instead of crashing", () => {
    assert.equal(ringContainsPoint([], 19.95, 73.75), false);
    assert.equal(ringContainsPoint([[73.7, 19.9], [73.8, 19.9]], 19.95, 73.75), false);
    assert.equal(ringContainsPoint([["a", 19.9], [73.8, 19.9], [73.8, 20.0], [73.7, 20.0], [73.7, 19.9]], 19.95, 73.75), false);
    assert.equal(ringContainsPoint(null, 19.95, 73.75), false);
  });
});

describe("polygonContainsPoint", () => {
  it("uses the outer ring", () => {
    assert.equal(polygonContainsPoint(SQUARE_POLYGON, 19.95, 73.75), true);
    assert.equal(polygonContainsPoint(SQUARE_POLYGON, 19.1, 73.75), false);
  });
  it("rejects non-polygons and malformed polygons", () => {
    assert.equal(polygonContainsPoint({ type: "Point", coordinates: [1, 2] }, 19.95, 73.75), false);
    assert.equal(polygonContainsPoint({ type: "Polygon", coordinates: [] }, 19.95, 73.75), false);
    assert.equal(polygonContainsPoint(null, 19.95, 73.75), false);
  });
});

describe("coverageContainsPoint", () => {
  it("returns false for empty or non-array coverage (serves anywhere)", () => {
    assert.equal(coverageContainsPoint([], 19.95, 73.75), false);
    assert.equal(coverageContainsPoint(null, 19.95, 73.75), false);
  });
  it("matches when any polygon contains the point", () => {
    const far = {
      type: "Polygon",
      coordinates: [
        [
          [73.0, 19.0],
          [73.1, 19.0],
          [73.1, 19.1],
          [73.0, 19.1],
          [73.0, 19.0],
        ],
      ],
    };
    assert.equal(coverageContainsPoint([far, SQUARE_POLYGON], 19.95, 73.75), true);
    assert.equal(coverageContainsPoint([far], 19.95, 73.75), false);
  });
});

describe("ringAround", () => {
  it("builds a closed ring with first == last", () => {
    const ring = ringAround(19.9975, 73.7898, 0.02);
    assert.equal(ring.length, 5);
    assert.deepEqual(ring[0], ring[ring.length - 1]);
  });
});

describe("validateCoverage", () => {
  it("accepts a valid polygon and auto-closes open rings", () => {
    const open = { type: "Polygon", coordinates: [SQUARE.slice(0, 4)] }; // unclosed
    const res = validateCoverage([open]);
    assert.equal(res.ok, true);
    assert.equal(res.coverage[0].coordinates[0].length, 5);
    assert.deepEqual(res.coverage[0].coordinates[0][0], res.coverage[0].coordinates[0][4]);
  });
  it("rejects non-array input and too many polygons", () => {
    assert.equal(validateCoverage(null).ok, false);
    assert.equal(validateCoverage("nope").ok, false);
    const many = Array.from({ length: 13 }, () => SQUARE_POLYGON);
    assert.equal(validateCoverage(many).ok, false);
  });
  it("rejects malformed polygons, tiny rings and invalid coordinates", () => {
    assert.equal(validateCoverage([{ type: "Point", coordinates: [1, 2] }]).ok, false);
    assert.equal(validateCoverage([{ type: "Polygon", coordinates: [[[73.7, 19.9], [73.8, 19.9]]] }]).ok, false);
    assert.equal(
      validateCoverage([{ type: "Polygon", coordinates: [[[73.7, 999], [73.8, 19.9], [73.8, 20.0], [73.7, 20.0]]] }]).ok,
      false
    );
    assert.equal(
      validateCoverage([{ type: "Polygon", coordinates: [[["a", 19.9], [73.8, 19.9], [73.8, 20.0], [73.7, 20.0]]] }]).ok,
      false
    );
  });
  it("rejects rings over the vertex budget", () => {
    const hugeRing = Array.from({ length: 301 }, (_, i) => [73.7 + (i % 100) * 0.001, 19.9 + (i % 100) * 0.0009]);
    assert.equal(validateCoverage([{ type: "Polygon", coordinates: [hugeRing] }]).ok, false);
  });
});
