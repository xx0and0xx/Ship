# Equipo espacial

Juego cooperativo para 2 a 8 personas, pensado para una sesión de 30 minutos por Meet con enfoque en orientación al logro. Cada persona ve un panel con controles de nombres raros. Arriba aparece una orden con cuenta regresiva, pero casi nunca es para su panel: se la tiene que dictar al compañero que tiene ese control. Si una orden vence, el casco de la nave se daña.

## Cómo se juega

- 3 rondas de hasta 5 minutos (se puede cambiar entre 3 y 6 minutos).
- Antes de cada ronda el equipo fija una meta: **llegar a un nivel** (sube un nivel cada 45 segundos) o **resistir un tiempo** en el cronómetro.
- Al terminar cada ronda aparece el análisis: meta contra resultado, cómo le fue a cada tripulante y las mejoras que se implementarán en la siguiente ronda.
- Después de la ronda 3 se muestra el resumen de la misión, con las mejoras que fueron implementando, que se puede copiar.

Agenda sugerida: 0 a 4 min entrada y meta · 4 a 11 ronda 1 + análisis · 11 a 19 ronda 2 + análisis · 19 a 26 ronda 3 · 26 a 30 resumen y cierre.

## Instalación

1. Crea una hoja de cálculo nueva en Google Sheets. En **Extensiones > Apps Script** pega el contenido de `apps-script/Codigo.gs`.
2. Cambia `CLAVE_FACILITADOR` por una clave tuya.
3. Ejecuta la función `configurar` una vez (te pedirá permisos).
4. **Implementar > Nueva implementación > Aplicación web**. Ejecutar como: tú. Quién tiene acceso: **Cualquier usuario**. Copia la URL que termina en `/exec`.
5. En `index.html`, pega esa URL en la constante `API_URL`.
6. En GitHub: **Settings > Pages**, rama `main`, carpeta `/ (root)`. El enlace será `https://TU_USUARIO.github.io/ship/`.

Si cambias `Codigo.gs` más adelante, en Apps Script usa **Implementar > Administrar implementaciones > Editar > Nueva versión**; si no, la URL sigue sirviendo el código anterior.

## Uso en la sesión

- Todos entran con el mismo enlace, escriben su nombre y suben a la nave.
- Quien facilita agrega `#facilitar` al final del enlace (respetando las mayúsculas del repositorio, por ejemplo `/Ship/#facilitar`) y escribe la clave. Desde el panel de facilitación puede:
  - **Despegar** cada ronda y **Terminar ronda ahora**.
  - **Pausar / Reanudar** el reloj: se detienen el cronómetro, el casco y las barras de tiempo de las órdenes para todos los tripulantes.
  - **Repetir ronda**: vuelve a jugar la ronda actual desde cero.
  - Ver en vivo el nivel, el casco, las órdenes activas (quién la recibe y a quién le toca cumplirla) y lo cumplido y vencido por tripulante.
  - **Ajustes de ensayo**: ritmo de órdenes lento (×1,5 o ×2,5) y casco invulnerable, para practicar con calma. Los resultados de ensayo se marcan como "MODO ENSAYO".
  - Cambiar la duración máxima de la ronda, quitar a un tripulante (la × de su nombre), reiniciar la partida o vaciar la tripulación.
- Cualquier tripulante puede cambiar la meta entre rondas. En el análisis, solo facilitación ve las preguntas de guía (¿Qué hicimos bien? ¿Qué se nos complicó?) y anota las mejoras que el equipo va a implementar en la siguiente ronda. Esas mejoras quedan como una lista de verificación en la esquina (en pantallas anchas siempre visible; en celular, en el botón «Mejoras» junto al nombre) y cualquier tripulante puede marcarlas como hechas.
- Antes de la sesión real, prueba con 2 o 3 ventanas de incógnito y al final pulsa **Reiniciar partida** y **Vaciar tripulación**.

## Cómo está hecho

- `index.html`: pantalla del juego. `motor.js`: reglas del juego.
- Todas las pantallas generan las mismas órdenes a partir de una semilla y la hora de inicio del servidor, así que ninguna pantalla "dirige" la partida y quien se desconecte puede volver a entrar.
- Google Sheets guarda solo la tripulación, el estado de la partida y las órdenes cumplidas.
- Las pantallas consultan la hoja cada 2 segundos, por eso las órdenes duran 15 segundos al inicio y se acortan hasta 6,5 segundos.
- La pausa guarda en la hoja el momento en que se detuvo y se reanudó el reloj; todas las pantallas descuentan ese tiempo, así que siguen sincronizadas.
- Cuando el casco se daña hay sacudida, destello rojo, chispas y vibración en celulares. Con el casco por debajo de 60 %, 35 % y 15 % aparecen más grietas y, desde 35 %, un borde rojo que parpadea y una alerta.
