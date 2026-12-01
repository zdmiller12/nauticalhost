# Feature Request: Define Logo Widget

Add a new widget (\*extending the pattern established by the existing "Balance Accounts" widget) called 'Define a Logo'.

The widget will allow users to define a "logo" by following dialog options outlined below. Once users are finished, they should be able to download their logo as a package, which includes a set of the logo graphics in various resolutions and formats, including a standard favicon set (\*like those produced by the python package `favicons.Favicons`)

- graphics formats: PNG, SVG, favicon
- graphics sizes: small, medium, and large
- logo definition file

The logo "package" should be downloaded as a single ZIP.

## Logo Definition

The following fields make up the logo definition, which will be used to populate the logo definition file _and_ used to populate metadata in the graphics files.

```yaml
author: <string> (user defines. limit to reasonable size. maybe 41 characters?)
date: YYYY-MM-DD (populated automatically)
definition:
  more: help me populate using the Definition Steps below
description: <string> (user defines. limit to reasonable size. maybe 149 characters?)
slug: <string> (user defines. limit to reasonable size. maybe 31 characters?)
```

## Definition Steps

1. set shape (options include regular polygons up to 8 sides, including circle)
2. set rotation (counter-clockwise positive. _see note below_)
3. set colors, line widths, and joins (_see table below_)
4. set sequence transformations (up to 5. _see section below_)

### Sides, Vertices, and Rotation

- circle
  - only 1 side
  - 0 verticies
- polygons with an odd number of sides
  - initially oriented with a vertex (vertex 0) top-center (12 o'clock) position
  - sides and vertices increment in positive counter-clockwise fashion
- polygons with an even number of sides
  - initially oriented with a horizontal side (side 0) on top position
  - sides and vertices increment in positive counter-clockwise fashion

| Logo Part                      | Can Set Color | Can Set Transparency | Can Set Line Width | Can Set Join Style |
| ------------------------------ | ------------- | -------------------- | ------------------ | ------------------ |
| background (exterior to shape) | yes           | yes                  | no                 | no                 |
| background (shape interior)    | yes           | yes                  | no                 | no                 |
| each side                      | yes           | yes                  | yes                | no                 |
| each vertex                    | no            | no                   | no                 | yes                |

### Transformations

Help determine an appropriate library to use for these transformation steps. Standard GIS and/or computer graphics transformations should be supported, so users should be presented with a list of what is supported, ideally grouped in a sensible way and paired with links to the corresponding transformation source/docs and/or helpful graphics about what the transformation will do.

Once a transformation is selected, users should populate any required parameters and also have the option to set any optional parameters. Ideally this parameter setting is intelligent enough such that the user interface displays compatible widgets with any appropriate thresholds applied or enumeration-like options pre-populated for choosing.

## Plans

Include mock-ups of the interface and/or flow for feedback.

## Open Questions

### Implementation

Does it make sense to get Rust involved at all? I only ask because I would like more exposure to the language and there already exists a [georust](https://github.com/georust/geos) package.
