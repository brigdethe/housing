# House JSON and recovery

[Docs](README.md) · [Architecture](ARCHITECTURE.md) · [Troubleshooting](TROUBLESHOOTING.md)

**File → Save a copy** downloads `house.house.json`. Autosave uses the local storage key `house-builder:current` for the current origin. Both carry the same design. For a reliable backup, keep the downloaded file outside the browser.

## A complete example

Save the JSON below as `room.house.json`. In a fresh browser profile, choose **File → Open**. Expect one 20 × 16 ft room with a door centred on its first wall and a gable roof.

```json
{
  "version": 2,
  "nextId": 6,
  "roof": "gable",
  "floors": [
    {
      "walls": [
        { "id": "w1", "a": { "x": 0, "z": 0 }, "b": { "x": 20, "z": 0 } },
        { "id": "w2", "a": { "x": 20, "z": 0 }, "b": { "x": 20, "z": 16 } },
        { "id": "w3", "a": { "x": 20, "z": 16 }, "b": { "x": 0, "z": 16 } },
        { "id": "w4", "a": { "x": 0, "z": 16 }, "b": { "x": 0, "z": 0 } }
      ],
      "openings": [
        { "id": "o5", "wallId": "w1", "type": "door", "offset": 10, "flip": false }
      ]
    }
  ],
  "stairs": []
}
```

## Version 2 fields

| Field | Meaning |
| --- | --- |
| `version`, `nextId` | Current version is 2. The parser raises the next ID counter as needed to avoid reusing numbered IDs. |
| `roof` | Whole-house default. One of `none`, `flat`, `gable` or `hip`. |
| `floors` | Ordered bottom to top. At least one entry. Each floor has `walls` and `openings` arrays, even when empty. |
| `stairs` | Flights with `id`, `x`, `z`, `floor` and `turn`. The next floor must exist. Turns 0, 1, 2 and 3 point uphill along −z, +x, +z and −x. |
| `materials` | Optional `wall`, `roof` and `trim` entries. Each has a `finish` from [materials.js](../src/materials.js) and a six-digit hexadecimal `color` such as `#35536a`. |
| `outside` | Optional. `height` is how far the house stands above the ground, from 0.5 to 4 ft, and 0.5 without it. `grass` is a Boolean. `parts` lists what stands on the ground. |
| `roofSections` | Optional overrides with a unique current section `key` and `style`. Sloped sections require integer `pitch` from 1 to 12 inches per foot. Omit pitch for flat or off. Generate keys with [roofSections](../src/model/roof.js). |

A wall connects points `a` and `b` and can have a Boolean `bearing` flag. Its optional `height`, from 1 to 16 ft, is the height someone chose. Without it the wall is as high as the ceiling. What shows can differ, because [heights.js](../src/heights.js) keeps walls under a floor or roof full and leaves room for openings. An opening references a wall on its own floor. Its `offset` measures the distance to its centre from endpoint `a` in feet. Each opening requires `flip`. A door may also carry `mirrored`.

The opening types `arch`, `circle` and `rectangle` are holes. Each requires its own `width`, `height` and `sill`, the distance from the floor, in feet. Both sizes are at least 1 ft, a circle's are equal, and the top stays 0.5 ft below the ceiling. Doors and windows have fixed sizes and store none.

An opening can carry `steps`, with a `width`, the depth of the `landing` and an optional `rail`, and a `canopy`, with a `width`, `depth`, `style` (`flat` or `gable`) and Boolean `posts`. Walls and balconies can have a `rail`. A `rail` is `bars`, `posts` or `glass`.

Each of the `outside.parts` has an `id` and a `type`. A `path` has ends `a` and `b` and a `width`. A `railing` has ends and a `style`, one of the rails above. A `tree` has `x`, `z`, its height as `size` and a `style` (`round` or `pine`). A `bush` has `x`, `z` and `size`. The allowed sizes are in [outside.js](../src/outside.js). Steps upstairs or indoors are kept but not shown.

Optional floor values include `wallThickness`, `wallHeight`, `columns`, `balconies` and `roomNames`. A column stores a point and an ID. A balcony stores ordered opposite corners and an ID. Room labels reference boundary `wallIds` and contain a trimmed `name` of 1–60 characters.

The file omits history, clipboard, selection, active floor, camera, Cutaway, Explode, sun controls and Walk position. Rooms, meshes and shadows are derived.

## Validation and compatibility

- [Files](../src/files.js) rejects uploads larger than 5 MiB. [Storage](../src/storage.js) checks text length, known fields and the encoded size of the normalized result.
- Coordinates must be finite and within ±1,000 ft. Entity IDs must be unique throughout the house and contain 1–40 characters. See [house limits](../src/house.js) for per-floor and stair caps.
- Version 1 expects two floors. Loading upgrades flights to start on floor index 0. New saves use version 2. Older readers can discard fields added later, so keep the original copy.
- A parseable house can still have an unsupported room, which the editor opens for [repair in Flat](TROUBLESHOOTING.md#3d-will-not-open), or an incomplete landing, which only shows a notice.
- `serializeHouse` writes JSON. `parseHouse` validates it and throws `HouseFileError` on refusal. When extending the format, cover malformed input, old saves and a round trip in [storage tests](../tests/storage.test.js).
