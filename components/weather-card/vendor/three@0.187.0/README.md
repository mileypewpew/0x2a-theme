# three@0.187.0

Lokal kopi til prototypen. Kortet laster fila med `import()`, ikke fra et CDN.

Three.js 0.187 publiserer `build/three.module.js`, som importerer `build/three.core.js`. Prototypen skal ha én fil. `three.module.min.js` er de to filene samlet og minifisert med esbuild 0.24.2:

```bash
esbuild build/three.module.js --bundle --format=esm --minify --legal-comments=inline --outfile=three.module.min.js
```

Lisensen er MIT, se `LICENSE`. Sjekksummen er laget med `sha256sum` og ligger i `three.module.min.js.sha256`.
