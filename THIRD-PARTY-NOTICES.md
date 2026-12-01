# Third-party notices

The code of this game is our own. A few small helper functions and sets of numbers are adapted
from the MIT-licensed projects below; each place is marked with a short comment next to it.

- **blendi-watercolour**, `Copyright (c) 2026 Patch`: the short brush strokes on the ground in
  `tfStrokes` (`src/world/glsl/look.ts`): one wedge-shaped stroke per grid cell, looked for in
  the 3 x 3 cells around.
- **hoshi-no-tani**, `Copyright (c) 2026 Lentils (https://codepen.io/editor/lentils801/pen/019f9b4b-10d7-7f77-817f-f4eb83fdb289)`
  and `Copyright (c) 2026 Rob Howard (https://github.com/howarddc)`:
  - the icosahedron table, its subdivision, the three bump terms of a ball and the 2D gradient
    noise `noise2` with its permutation table (`src/props/puff.ts`);
  - the half-lambert three-colour ramp of the toon shading (`src/props/glsl/toon.ts`);
  - the steps and start numbers of the final colour grade (`src/render/grade.ts`,
    `src/render/glsl/post.ts`), and the gradient noise of its paper grain.

  Both copyright notices above must be retained in all copies or substantial portions of the
  Software, including derivative works.
- **Hash without Sine** (Shadertoy 4djSRW), `Copyright (c)2014 David Hoskins.`: the `hash12`
  and `hash42` hash functions in the shaders.

All three are under the MIT License:

```
MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
