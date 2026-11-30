# Crear páginas y lanzar requisitos desde la CLI

Candidato 1.7.25. Requiere `pageCreation:1` en la CLI y en el propietario del runtime. Consultar `version` y `help` del paquete instalado antes de usarlo; compilar no actualiza una instalación existente.

## Preparar una petición

Guardar un archivo JSON regular de hasta 60 KB. Este ejemplo crea una página con rama y worktree nuevos, entrega el requisito y solicita ejecutar un workflow existente. Sustituir las rutas y el ID del workflow:

```json
{
  "requestId": "prepare-req-example-001",
  "name": "REQ-EJEMPLO-001 - Exportar informes",
  "objective": "Implementar la exportación CSV y verificar sus criterios de aceptación.",
  "requirementId": "REQ-EJEMPLO-001",
  "requirementText": "Exportar columnas y filas del informe a CSV, incluyendo caracteres Unicode y campos vacíos.",
  "mode": "create",
  "repository": "C:/proyectos/ejemplo",
  "branch": "feat/req-example-001",
  "base": "main",
  "allowGitignoreUpdate": true,
  "launch": {"workflowId": "workflow-implementacion"}
}
```

```text
node CLI create-page --vault ROOT --request REQUEST_JSON
node CLI inspect-page-request --vault ROOT --request-id prepare-req-example-001
```

`CLI`, `ROOT` y `REQUEST_JSON` representan rutas absolutas. `ROOT` selecciona la bóveda y su instalación; no selecciona implícitamente el repositorio ni el directorio de trabajo. En Windows, macOS y Linux deben usarse las rutas del sistema correspondiente.

| Campo | Contrato |
| --- | --- |
| `requestId` | Obligatorio y estable; hasta 120 caracteres, letras, números, punto, guion y guion bajo; comienza con letra o número. |
| `name`, `objective` | Nombre obligatorio; objetivo opcional incorporado al contexto de la página. |
| `mode` | `create`: worktree nuevo; `link`: worktree existente; `folder`: carpeta existente. |
| `repository`, `branch`, `base` | Obligatorios solo en `create`. La rama debe ser nueva. La base se resuelve al preparar el entorno: usar un SHA para fijarla desde el origen. |
| `directory` | Ruta absoluta existente, obligatoria solo en `link` y `folder`. |
| `allowGitignoreUpdate` | Por defecto `false`. En `create`, `true` autoriza a añadir la exclusión necesaria de los worktrees en ese proyecto. |
| `requirementId`, `requirementText` | Opcionales. El texto exige ID; se guarda como snapshot local y se verifica mediante hash antes de ejecutar. |
| `launch` | Opcional. Selecciona exactamente un `workflowId` o `taskId` del catálogo compartido para lanzarlo una vez tras el alta. |

`create` y `link` requieren worktrees habilitados previamente en Settings. `folder` no requiere Git. Los worktrees nuevos viven en `<repositorio>/.autooc/worktrees/<pageId>/`; no cambian la rama del checkout principal ni hacen staging o commit. La exclusión ya efectiva no se reescribe; también se respeta la aceptación previa guardada para ese proyecto. La CLI no activa preferencias por inferencia.

## Solicitudes desde tareas y workflows

Con un propietario compatible, la CLI entrega la petición a ese propietario. Durante una ejecución devuelve `status:"queued"`, `created:false` y un `pageId` reservado. El padre puede continuar: el propietario espera a que los runs registrados terminen correctamente y a que se liberen ejecuciones, escritores y terminales de la carpeta afectada antes de preparar Git y lanzar el hijo.

No esperar al hijo dentro del padre ni sustituir este recorrido por un `run --page` recursivo. Fallo, cancelación o incertidumbre de los runs previos bloquean la petición. El host autónomo atiende estas solicitudes durante su ejecución y procesa la cola antes de salir; no inicia un daemon ni transfiere ejecuciones entre hosts. Sin propietario, `create-page` procesa su solicitud en primer plano.

El código de salida 0 puede significar una entrega en cola: consultar siempre `status` y `created`. El código 1 indica rechazo, operación incierta o hijo fallido. `launchRunId` y `launchPhase` conservan la identidad y el resultado real del hijo; crear una página no demuestra que el requisito haya terminado. Tras el alta puede utilizarse también el comando existente `run --vault ROOT --workflow ID --page PAGE_ID` desde un contexto admitido por el runtime.

`requirementText` entrega un requisito que aún no existe en el commit base. Se guarda en `.autooc/requirement.md` dentro de la página, con referencia y hash. AI recibe la ruta; Code necesita su permiso explícito de bóveda para leerla. El archivo puede quedar sin seguimiento o ignorado por Git: no se confirma ni elimina automáticamente. No se copian otros documentos, secretos o dependencias del proyecto original.

## Consultas y recuperación

Los recibos viven en `runtime/page-requests`, separados del catálogo. La consulta no modifica el estado ni acredita que un proceso siga vivo. El mismo `requestId` con los mismos parámetros conserva la identidad; otro contenido produce conflicto. Una respuesta perdida no autoriza usar un ID nuevo ni repetir el lanzamiento.

| Estado | Significado |
| --- | --- |
| `queued` | Recibida, pendiente de preparar el entorno. |
| `preparing` | Preparación iniciada. Una pérdida del propietario exige revisar los efectos. |
| `environment` | Entorno observado, pendiente de confirmar el registro de la página. |
| `created` | Página registrada; puede faltar el lanzamiento solicitado. |
| `launching` | Lanzamiento iniciado; consultar el run registrado cuando exista. |
| `completed` | Petición procesada. `launchPhase` indica si el hijo terminó correctamente o falló. |
| `blocked` | Rechazo previo o runs anteriores sin completar correctamente; revisar `errorCode`. |
| `needs-review` | Resultado incierto o hijo no terminal; conservar la evidencia y usar los procedimientos oficiales del runtime. |

Tras reiniciar no se reproducen peticiones antiguas automáticamente. Reenviar explícitamente la misma petición permite continuar `queued`, `environment` o `created`, tras revalidar el entorno. No se repite Git ni un lanzamiento incierto. No borrar locks, journals o worktrees para desbloquearlos. Si un rechazo sin efectos exige cambiar parámetros o consentimiento, revisar la solicitud y darle un ID nuevo; esto no se aplica a resultados inciertos.

## Verificación del candidato

- Build y hashes de los siete componentes del paquete comprobados; versiones alineadas. Sin instalación, merge ni publicación de release.
- Selección inicial: 163/163 aprobadas. Selección ampliada: 211 aprobadas y 3 fallidas; se corrige la espera de la nueva prueba del plugin usando su barrera real de publicación.
- Revalidación secuencial de creación, CLI de páginas y prompts: 52 aprobadas, 0 fallidas y 1 omitida porque el anfitrión Windows bloquea la creación del enlace de prueba. La cancelación existente pasa aislada; se conserva el fallo observado bajo carga.
- Lifecycle en proceso separado: 149/149 aprobadas.
- Preparación del PR 1.7.25: build aprobado y 15/15 pruebas del runtime distribuido aprobadas tras alinear la versión. Sin cambios funcionales respecto al candidato probado.
- La suite general no está aprobada: pretest 310 aprobadas, 7 fallidas y 1 omitida; principal 829 aprobadas, 48 fallidas y 3 omitidas. Una regresión de preflight detectada en esa tanda se corrige y pasa después en la selección focal. Permanecen fallos de fixtures e integraciones Windows, OpenCode 2 y empaquetado PowerShell, sin atribuirlos todos a una causa demostrada.
- Se usan procesos Node/Git y bóvedas sintéticas; el bundle plugin se carga con dobles de Obsidian. GUI nativa, proveedores autenticados y ejecución nativa macOS/Linux pendientes de verificación.

## Recuperación de un alta parcial y carpetas retiradas (candidato)

### Resource-scoped creation (development candidate)

The UI, loaded-owner CLI and standalone CLI admit an independent folder and new
branch without first recovering an unrelated archived Page whose folder is missing
and whose execution remains uncertain. The old Page, history and journal stay
unchanged. Archiving or a missing folder alone does not release a resource claim;
completed worktree removal releases the directory claim, not the retained branch.

Admission checks physical folder identity and overlap before Git preparation and
again at registration; branch ownership is repository-scoped. An affected identity
that cannot be verified fails safely. Directory, branch and terminal conflicts
report the owning Page or Main workspace, resource and supported next action.
CLI resource-conflict receipts expose `errorCode`, `diagnostic.pageId`,
`diagnostic.directory` and `errorMessage`. Choose an independent folder or new
branch, or link an existing independent worktree rather than recreating its branch.
Close a conflicting terminal and confirm its actual exit through Page controls;
never delete reservations or journals to bypass a refusal.

Creation does not bypass the execution lease, live-owner exclusion, serialized
catalog writes or queued requests' successful-parent requirement. Failed or
uncertain explicit parents still block their children. Unknown/Main journal
uncertainty and incomplete writes retain strict checks. Optional launch, Page
management, global maintenance, installation/update and recovery keep their own
admission rules. Recovery below is for an authorized partial creation, not routine
preparation for another Page. See also the runtime skill's
[independent-creation guidance](../skills/autooc-runtime/SKILL.md#independent-creation-and-genuine-conflicts-development-candidate).

### Foreign disposition history (1.7.36 candidate)

For `mode:"create"`, valid foreign disposition history is readable only to prove
that a fresh Page, folder and branch are independent. Admission requires exact
retained Page/run/frozen-definition identity, verified evidence and verifiable
current repository-scoped resource and declared dependency claims. A fresh
request/run/source ID alone proves nothing. Unmapped foreign paths, unknown/Main
identities, referenced bindings, reservations and related pending effects remain
blocked. Other unresolved creation requests are conservative dependency blockers.

Known history denials return `errorCode` and a fixed actionable `errorMessage`:

| Code | Meaning |
| --- | --- |
| `PAGE_HISTORY_IDENTITY_UNPROVEN` | Retained identity or local resource independence cannot be verified. |
| `PAGE_HISTORY_EVIDENCE_INVALID` | Required history evidence is missing, unsafe or inconsistent. |
| `PAGE_HISTORY_DEPENDENCY` | A referenced binding or unresolved dependency prevents admission. |
| `PAGE_HISTORY_RESOURCE_CONFLICT` | Historical work reserves a related folder or branch. |

Unlike ordinary directory conflicts described above, these history denials do
not expose `diagnostic.pageId`, `diagnostic.directory` or raw historical exceptions.
Unknown errors retain a safe fallback. Admission repeats after asynchronous Git
ownership checks and before registration. A later conflict leaves prepared
effects and the original request for inspection, not automatic replay or a new
request ID as retry.

Creation never applies a foreign decision as authority to resume, release,
replace or reuse historical work. Preserve journals, snapshots, locks,
reservations and original identities; do not delete evidence, rewrite historical
paths, migrate decisions or use `recover-page-request` to bypass a history denial.
Existing-folder admission, operational recovery and optional launch retain their
own strict checks. See the [Page independence limits](../docs/work-pages.md#new-pages-beside-foreign-disposition-history-1736-candidate).
This candidate contract does not imply publication, real-vault installation or
native Ubuntu acceptance; those observations require separate artifact-identified
evidence, not build/package checks or plugin/DOM mocks.

### Explicit partial-registration recovery

Para una creación cuyo worktree existe pero cuya Page no se registró, después de revisar sus efectos y autorizar la recuperación:

```text
node CLI recover-page-request --vault ROOT --request-id REQUEST_ID
node CLI inspect-page-request --vault ROOT --request-id REQUEST_ID
```

Se requiere `pageCreationRecovery:1` en la CLI y en el propietario cargado. Se utiliza la petición durable original: mismo `requestId`, `pageId`, datos de requisito e historial; no editar el recibo ni generar otra solicitud. El propietario verifica repositorio, carpeta reservada, rama, registro Git y ausencia de otra Page vinculada. Conserva los errores previos en `recoveryHistory` y registra la Page existente sin ejecutar `git worktree add`, checkout, borrados ni lanzamientos (aunque la solicitud original incluyera `launch`). En recibos antiguos que no conservaron el commit base no se inventa ese dato. La recuperación de un lanzamiento iniciado está excluida.

Las sesiones CLI de Main pueden permanecer abiertas al crear un worktree independiente y al archivar, retirar o eliminar una Page ajena. Las sesiones en la carpeta afectada, rutas no verificables, operaciones de catálogo y ejecuciones no resueltas mantienen sus bloqueos. Merge conserva sus comprobaciones sobre el destino. La actualización del paquete sigue requiriendo su propio procedimiento de inactividad.
