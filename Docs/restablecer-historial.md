# Restablecer el historial operativo de AutoOC

Candidata para `REQ-20261201-001`. Sustituye la recuperación específica de
`create-page` del PR #81. En esta rama, el botón de Ajustes y `reset-history`
comparten una operación de separación lógica; no se eliminan los journals.

La CLI autónoma ejecuta `reset-history --vault ROOT --review` y, con aprobación,
`reset-history --vault ROOT --apply REVIEW_HASH`. Si el plugin está cargado se
usa el botón del propietario. El punto de confirmación es una sustitución
atómica del recibo local: antes no se aparta ningún registro, y después solo
se apartan las versiones exactas seleccionadas. La decisión repetida no
aparta trabajos posteriores. Los registros referenciados se conservan.

El usuario quiere seguir trabajando en la misma bóveda y el mismo repositorio
aunque no le interese conservar el historial operativo activo de una instalación
anterior. No debería necesitar conocer los IDs de las ejecuciones antiguas.

## Contrato de la operación

- **Interfaz:** «Restablecer historial de AutoOC» muestra qué historial se
  apartará y pide confirmar. Debe distinguir la falta de definiciones antiguas
  de una ejecución realmente activa.
- **CLI:** el agente descubre la operación en `version` y `help`, consulta su
  alcance y aplica la misma decisión que la interfaz. Repetirla no debe apartar
  actividad nueva. Una respuesta incierta se consulta por identidad.
- **Datos:** conservar bóveda, notas, configuración, tareas, workflows, Pages,
  IDs y estado de Git. Apartar el estado histórico no equivale a declarar
  exitosas las ejecuciones desconocidas. La operación no crea una Page ni
  reanuda trabajos anteriores.
- **Propietario:** si hay trabajo activo, una reserva incompatible o una
  escritura pendiente, indicar el motivo y no modificar el historial. Una
  interrupción no debe dejar un historial parcialmente restablecido abierto
  a trabajo nuevo.
- **Skill distribuida:** indicar cómo reconocer la capacidad instalada, qué
  requiere autorización, cómo comprobar el resultado y cuándo detenerse.

## Prueba de aceptación

En una bóveda sintética de Ubuntu con dos ejecuciones históricas de Windows
cuyas definiciones ya no existen, reproducir el rechazo ordinario de creación.
Restablecer desde la interfaz y, en una copia equivalente, desde la CLI.
Comprobar que ambas conservan el catálogo y Git, y que después el `create-page`
ordinario crea una sola Page, rama y worktree al repetir la misma solicitud.
Ejecutar una tarea ordinaria posterior. Ensayar además una interrupción durante
el restablecimiento y la negativa sin efectos cuando existe trabajo activo.
