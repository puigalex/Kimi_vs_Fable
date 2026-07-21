# Ciudad Abierta — Prototipo de mundo abierto estilo GTA para navegador

Prototipo funcional de juego de mundo abierto (estilo GTA con cámara en tercera
persona) que corre **de forma nativa en el navegador**, sin motores comerciales.
Explora la ciudad a pie, roba coches, esquiva el tráfico, recoge dinero y
observa cómo peatones y vehículos con IA dan vida a las calles.

![Stack](https://img.shields.io/badge/stack-Three.js%20%2B%20JS%20nativo-blue)

---

## Ejecución inmediata

El proyecto es **100 % auto-contenido** (Three.js está incluido en `lib/`, no
hace falta conexión a internet ni `npm install`). Solo necesita un servidor
estático porque usa módulos ES:

```bash
# Opción 1 — Python (ya instalado en la mayoría de sistemas)
python3 -m http.server 8080
# o simplemente:  npm start

# Opción 2 — Node
npx serve .

# Opción 3 — VS Code: extensión "Live Server" → Open with Live Server
```

Después abre **http://localhost:8080** en tu navegador (Chrome, Firefox, Edge
o Safari recientes). No hay pasos de compilación.

## Controles

| Tecla | Acción |
|---|---|
| **W A S D** / flechas | Moverse a pie · Acelerar/frenar y girar en coche |
| **Shift** | Correr |
| **E** | Entrar / salir del vehículo más cercano |
| **Espacio** | Freno de mano (derrape) |
| **Clic izquierdo / F / Ctrl** | Disparar (con auto-apuntado) |
| **1 / 2 / 3** | Puños / Pistola / Subfusil |
| **Ratón (arrastrar)** | Orbitar la cámara |
| **H** | Mostrar/ocultar la ayuda |

## Tecnologías elegidas y por qué

| Área | Elección | Motivo |
|---|---|---|
| Renderizado | **Three.js r158 (WebGL)** | 3D real con cámara de seguimiento estilo GTA; es la librería WebGL más madura y ligera para este alcance. Incluida localmente en `lib/three.module.js`. |
| Físicas | **Motor arcade propio** (`src/physics.js`) | Para un juego de conducción arcade, colisiones círculo-vs-AABB con rejilla espacial son más rápidas, estables y deterministas que un motor genérico (Cannon/Ammo), y pesan 0 KB extra. Todas las consultas son O(vecinos). |
| Lenguaje | **JavaScript nativo (módulos ES)** | Cero dependencias de build: el navegador ejecuta el código tal cual, cumpliendo "levantarse con un servidor simple". |
| UI/HUD | **HTML + CSS superpuestos al canvas** | Minimapa (canvas 2D), barra de vida, dinero, reloj, velocímetro y avisos, como pide el requerimiento. |

## Características implementadas

- **Mundo abierto sin cargas**: ciudad procedural determinista de 8×8 manzanas
  (rejilla de calles con carriles, pasos de cebra, aceras, ~200 edificios
  instanciados con ventanas iluminadas, y parques con árboles).
- **Personaje**: caminar/correr con animación procedural, movimiento relativo a
  la cámara, colisiones y empuje al ser atropellado.
- **Vehículos**: entrar/salir de cualquier coche (¡incluidos los del tráfico!),
  físicas de aceleración, frenada, dirección dependiente de la velocidad,
  freno de mano con derrape, rebote contra edificios y ruedas animadas.
- **IA de tráfico**: los coches circulan por su carril (conducción por la
  derecha), giran en los cruces siguiendo curvas Bézier, respetan la distancia
  de seguridad y frenan ante coches y peatones.
- **IA de peatones**: pasean por las aceras de cada manzana, huyen de los
  coches rápidos y de los tiroteos, y caen si los atropellas.
- **Armas y disparos**: recoge pistolas y subfusiles por las aceras (iconos con
  aro naranja, también marcados en el minimapa). Disparo con auto-apuntado
  estilo GTA clásico al peatón más cercano en tu cono frontal, con línea de
  visión real (los muros paran las balas), trazadoras, fogonazo y sonido
  procedural WebAudio. Los peatones abatidos sueltan dinero, y ganar
  notoriedad enciende las estrellas de búsqueda del HUD (decaen con el tiempo).
- **HUD estilo GTA**: minimapa circular centrado en el jugador (con coches y
  recogibles), barra de vida con regeneración, contador de dinero, reloj del
  juego y velocímetro.
- **Reglas**: recoge los discos verdes para ganar `$50`; si te atropellan
  pierdes vida; al morir reapareces perdiendo `$100`.

## Arquitectura del código

```
fable/
├── index.html          # Página + HUD (HTML/CSS sobre el canvas)
├── package.json        # Solo metadatos y script de arranque
├── lib/
│   └── three.module.js # Three.js r158 (local, sin CDN)
└── src/
    ├── main.js         # Bootstrap, cámara, bucle y reglas del juego
    ├── config.js       # Parámetros del mundo/gameplay y red viaria
    ├── input.js        # Teclado y ratón
    ├── physics.js      # Rejilla espacial + colisiones círculo-vs-AABB
    ├── city.js         # Generación procedural: suelo, edificios, parques, minimapa
    ├── player.js       # Personaje, animación y movimiento
    ├── vehicle.js      # Malla del coche, conducción del jugador e IA de navegación
    ├── traffic.js      # Spawns de tráfico/aparcados, obstáculos, colisiones coche-coche
    ├── pedestrians.js  # IA de peatones (paseo, huida, atropello)
    ├── weapons.js      # Recogibles de armas, disparo con auto-apuntado y efectos
    ├── audio.js        # Sonido procedural WebAudio (disparos, recogibles)
    ├── hud.js          # Minimapa y elementos DOM del HUD
    └── style.css       # Estilos del HUD
```

La lógica está separada por responsabilidades: **renderizado** (Three.js en
`city/player/vehicle`), **físicas** (`physics.js`, sin dependencia del render)
y **estado/reglas** (`main.js`, `hud.js`). La ciudad usa `InstancedMesh` para
edificios y árboles y una única textura de canvas para todo el suelo, así que
el mundo entero se dibuja en unas pocas draw calls y mantiene 60 fps con
facilidad.

## Rendimiento

- Edificios y árboles instanciados (1 draw call por tipo).
- Sombras de un solo `DirectionalLight` con frustum ajustado que sigue al jugador.
- Físicas con rejilla espacial (sin O(n²) contra la geometría del mundo).
- Niebla + culling de frustum nativo de Three.js limitan el sobredibujado.

## Dependencias

Ninguna externa en tiempo de ejecución más allá de **Three.js r158**, que ya
está incluido en el repositorio (`lib/three.module.js`, licencia MIT).
