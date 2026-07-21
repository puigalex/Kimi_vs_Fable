# Prototipos de mundo abierto estilo GTA en el navegador

Dos prototipos independientes de juego de mundo abierto (cámara en tercera
persona, estilo GTA clásico) que corren **100 % en el navegador**, sin motores
comerciales ni paso de compilación. Cada uno es autocontenido: Three.js va
incluido en el propio proyecto, así que no hace falta `npm install` ni conexión
a internet — solo un servidor estático.

| Proyecto | Carpeta | Three.js | Rasgos distintivos |
|---|---|---|---|
| **Ciudad Abierta** | [`fable/`](fable/) | r158 (en `lib/`) | Ciudad 8×8, dinero y recogibles, armas con auto-apuntado, audio procedural WebAudio |
| **Ciudad K3** | [`k3/`](k3/) | r160 (en `libs/`) | Ciudad 9×9, policía que persigue con nivel de búsqueda ★, pointer lock, pantalla de muerte |

## Ejecución rápida

Entra en la carpeta del prototipo que quieras probar y levanta un servidor
estático (los módulos ES lo requieren; no vale abrir `index.html` con doble clic):

```bash
cd fable   # o: cd k3
python3 -m http.server 8080
# abre http://localhost:8080
```

Cada carpeta tiene su propio `README.md` con controles, arquitectura y
decisiones técnicas.
