# CIUDAD K3 — Prototipo de mundo abierto estilo GTA (navegador)

Prototipo funcional de un juego de mundo abierto estilo GTA que se ejecuta
**100 % en el navegador**, sin motores comerciales ni paso de compilación.

![Genero](https://img.shields.io/badge/g%C3%A9nero-mundo%20abierto-blue) ![Stack](https://img.shields.io/badge/stack-Three.js%20%2B%20JS%20vanilla-green)

## Características

- **Mundo abierto urbano** generado proceduralmente: retícula de 9×9 manzanas
  con torres y edificios bajos, parques con árboles, aparcamientos, farolas y
  señalización vial. Sin pantallas de carga.
- **Control del personaje** en tercera persona: caminar, correr (Shift),
  cámara orbital con ratón (pointer lock), animación de extremidades.
- **Sistema de vehículos**: entrar/salir de cualquier coche (E), físicas
  arcade de aceleración, frenado, marcha atrás, dirección dependiente de la
  velocidad, derrape con freno de mano (Espacio), colisiones con edificios y
  otros coches. Coches aparcados **y del tráfico** robables.
- **IA de tráfico**: ~12 coches circulando por la red vial con carril derecho,
  giros aleatorios en cruces, frenado ante obstáculos y maniobra de marcha
  atrás si se atascan. Se reubican dinámicamente alrededor del jugador.
- **Peatones**: caminan por las aceras, cruzan la calle, huyen de coches a
  velocidad y pueden ser atropellados.
- **Armas**: pistolas flotando por la ciudad con anillo luminoso (estilo GTA).
  Recógelas caminando encima (+12 balas). Disparo hitscan con clic:
  trazadora, fogonazo e impacto; los edificios bloquean las balas y los
  peatones huyen despavoridos al oír disparos.
- **Nivel de búsqueda (★)**: atropellar peatones, dispararles o chocar
  patrullas sube estrellas (hasta 5). La **policía** te persigue navegando
  por la red vial y embistiendo en cuanto te alcanza. Las estrellas decaen
  con el tiempo.
- **HUD** en HTML/CSS superpuesto: minimapa en tiempo real (coches, peatones,
  policía parpadeante), barra de vida con regeneración, estrellas de búsqueda,
  velocímetro y avisos contextuales.
- **Muerte y reaparición**: pantalla de ELIMINADO y respawn en el centro.

## Tecnologías elegidas

| Capa | Elección | Motivo |
|---|---|---|
| Render 3D | **Three.js r160** (WebGL), vendored en `libs/` | Ligero, maduro, sin build; funciona offline |
| Físicas | **Motor arcade propio** (`js/physics.js`) | Colisiones círculo-AABB y modelo de conducción arcade: más fluido y estable para este prototipo que una librería genérica |
| HUD / Minimapa | HTML/CSS + Canvas 2D | Superposición nativa, coste cero |
| Lenguaje | JavaScript ES Modules nativo | Sin transpiladores; cualquier servidor estático vale |

Dependencias de ejecución: **ninguna** (Three.js está incluido en `libs/`).
Solo necesitas un navegador moderno con WebGL y un servidor estático.

## Ejecución inmediata

Desde esta carpeta, elige una opción:

```bash
# Opción 1: Python (ya instalado en casi todo)
python3 -m http.server 8000

# Opción 2: Node
npx serve -l 8000 .

# Opción 3: VS Code -> extensión "Live Server" -> "Go Live"
```

Abre **http://localhost:8000** y pulsa **JUGAR**.

> Es necesario servir por HTTP (no abrir `index.html` con doble clic) porque
> el juego usa ES Modules.

## Controles

| Tecla | Acción |
|---|---|
| `W A S D` / `Flechas` | Moverse / acelerar, frenar y girar |
| `Shift` | Correr |
| Ratón | Cámara / apuntar (clic en JUGAR bloquea el puntero) |
| `Clic izquierdo` | Disparar (con arma recogida) |
| `E` | Entrar / salir de vehículos |
| `Espacio` | Freno de mano |
| `R` | Reposicionar el coche en el cruce más cercano |
| `Esc` | Pausa |

> Los controles aceptan tanto la posición física de la tecla (`e.code`) como
> la tecla etiquetada (`e.key`): funcionan en QWERTY, AZERTY, Dvorak, etc.

## Estructura del código

```
index.html          Shell + importmap + HUD
css/style.css       Estilos del HUD, menú y pantalla de muerte
libs/three.module.js  Three.js r160 (vendor)
js/
  main.js           Arranque: renderer, luces, bucle, pausa
  config.js         Constantes del mundo y del gameplay
  world.js          Generación procedural de la ciudad y grafo vial
  physics.js        Físicas arcade (círculo-AABB, empujes)
  vehicle.js        Coche: modelo low-poly + conducción arcade
  player.js         Personaje a pie (movimiento + animación)
  traffic.js        IA de tráfico y policía
  pedestrians.js    IA de peatones
  weapons.js        Armas recogibles, disparo hitscan y efectos
  camera.js         Cámara en tercera persona
  hud.js            Minimapa, vida, estrellas, velocímetro
  game.js           Orquestación: estados, delitos, salud, muerte
```
