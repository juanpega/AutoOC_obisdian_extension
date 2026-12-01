# Crear páginas y lanzar requisitos desde la CLI

## Candidata 1.7.37: recuperación en Linux

`review-page-history` revisa la solicitud original sin modificarla. En Linux,
`plan-page-archive --vault ROOT --request ABSOLUTE_JSON` acepta
`{requestId,selectedRunIds,reviewHash}` y devuelve `planHash`.
Ni la revisión ni el plan ejecutan el archivado.

Con autorización para archivar, añade `planHash` al mismo JSON y ejecuta
`apply-page-archive --vault ROOT --request ABSOLUTE_JSON`. Repetir una
decisión finalizada consulta la misma Page. Tras una respuesta incierta,
usa `inspect-page-archive` antes de actuar. `recover-page-archive` con la
misma decisión puede continuar una retirada interrumpida bajo el mismo
propietario o finalizar una Page registrada. No presupongas que cambiar de
propietario permite reanudar cualquier etapa; conserva el recibo original.

Any `page-history-archive-*` entry beside the runtime is retained transaction
evidence, even if its runtime marker is missing or it claims to be committed.
Ordinary execution, Page creation, settings writes, cleanup and update remain
blocked; read-only evidence inspection remains available. Do not remove archive
directories, markers or leases manually. Unknown historical effects remain unknown.
No 1.7.37 release, native acceptance or real-data operation is claimed here.

### Read-only inspection after interruption

The development CLI also provides:

```text
node CLI inspect-page-archive --vault ROOT --request-id ORIGINAL_ID
```

This works without a running owner, including a retained dead-owner lease or
blocked plugin startup. It does not acquire/recover a lease, migrate settings,
publish a mailbox, run Git, dispatch a request or change evidence. It observes
the original request's archive only; it is not a complete installation inventory.

`status:"observed"` reports byte/provenance checks and one of `prepared`,
`retiring`, `retired`, `reservation-observed` or `continuation-observed`.
`reservation-observed` means the exact effect-free native queued receipt is
present while the transaction marker remains and all recorded retirement is
complete. It does not enqueue creation, transfer ownership or open admission.
`archiveIntegrity:"verified"`
means the bounded archived bytes match the retained plan, not that the plan is
authorized, the archive is eligible, or Git/registration succeeded. A continuation
summary is explicitly recorded state (`recordedCreated`), not verified effects.
`effectsVerified:false`, `authorizesCreation:false` and `recoveryAvailable:false`
remain mandatory. Unknown effects remain unknown.

Incomplete, unsafe, mismatched or observably changing evidence returns
`status:"inspection-required"`, `archiveIntegrity:"unverified"` and exit **2**,
without parser excerpts or private paths/content. `status:"no-archive"` means
only that no archive for this original ID was observed; it is not admission.
The observation rejects detected changes across cooperative reads but is not a
locked snapshot. Preserve all evidence and ownership; apply/recovery are still
unavailable. Never resend creation, remove a marker, or recover a lease merely
because inspection returned successfully.

Candidato 1.7.25. Requiere `pageCreation:1` en la CLI y en el propietario del runtime. Consultar `version` y `help` del paquete instalado antes de usarlo; compilar no actualiza una instalación existente.

## Preparar una petición

### Owner-managed history review (unfinished development capability)

Consult the exact executable's `help`; published 1.7.36 does not provide this
development command:

```text
node CLI review-page-history --vault ROOT --request ABSOLUTE_JSON
```

The regular JSON file is limited to 48,000 bytes and accepts only:

```json
{"requestId":"original-blocked-request","selectedRunIds":["first-run","second-run"]}
```

This is a read-only **history** review, not consent or an archive command. The
actual loaded owner handles it exclusively; without an owner the existing
foreground host acquires its normal lease. Ownership/mailbox transport may write
its ordinary private receipts, but review writes no plan, catalog, Git resource or
historical evidence. An incompatible owner never falls back to another executor.

The initial subset requires absent legacy Main definitions, verifiable unknown
evidence and its full successor closure, a verified original pre-Git refusal, and
no detected local reference, activity or resource conflict. Unknown operational
inventory fails closed. Present/changed/ambiguous definitions are separate refusal
reasons; missing definitions do not establish independence. Review binds exact
evidence, original source/requirement identity, reserved Page and actual settings
using digests, without returning historical paths, text or outputs. Repeating an
unchanged review does not create a Page.

Even `status:"reviewed"` returns `authorizesCreation:false` and
`applyAvailable:false`. The transaction barriers, recoverable archival, one linked
continuation, complete safety/performance verification and native Obsidian
acceptance are unfinished. There is **no supported unblock procedure yet**; do not
treat the hash as authorization, delete evidence, fabricate mappings, or retry
creation with a fresh ID. Preserve the original receipt and unknown outcomes.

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

### Read-only multi-run diagnosis (unfinished development candidate)

The development CLI adds:

```text
node CLI inspect-page-history --vault ROOT --request-id ORIGINAL_REQUEST_ID
```

Use absolute `CLI` and `ROOT` paths and check that this exact package's `help`
advertises the command. This is not available in the published base 1.7.36.
It reads the retained request and persisted catalog without acquiring ownership
or rewriting the original receipt. The JSON separates:

- `original`: validated request's recorded `pageId`, `status`, `created`, and
  allowlisted history `errorCode` when present.
- `assessmentSource:"persisted_read_only"` and `authorizesCreation:false`:
  this is not live-owner activity proof, admission or an archive authorization.
- `assessment`: `schemaVersion:1`, `complete`, sorted `runs` with `runId` and
  `checks`, plus installation-level `checks`. Each check has allowlisted
  `check`, `status`, `reason` and fixed `nextAction`.

Two unprefixed Main runs are reported separately, each with failed
`page_identity` and `page_mapping` checks; downstream independence is unavailable.
Missing identity/mapping does **not** prove independence. `complete:false`
explicitly signals unavailable proof, invalid evidence, pending writes or an
incomplete inventory. At most 64 runs are assessed, with at most four checks per
run; overflow is not a clean assessment. A complete assessment can still contain
blocking checks and never means creation is authorized. Local history is labelled
`LOCAL_HISTORY`; its normal activity/recovery checks remain required.

`PAGE_MAPPING_MISSING` means no retained row attributes that run;
`PAGE_MAPPING_INCONSISTENT` means retained attribution exists but fails the
expected identity/revision/phase comparison. Neither is repaired by inspection.
Reason, check and status are validated together; run checks cannot masquerade as
installation checks or report invalid evidence as verified/complete.
Installation `data.json.<token>.tmp` remnants, catalog write locks/intents and
runtime temporary/write/update/recovery markers make the observation incomplete
with `PENDING_WRITE`. Marker names and contents are not included in the output.
Pending markers are checked again after the asynchronous catalog/receipt
observation. A detected catalog, retained-request or history-evidence change
discards the run assessment and reports `INVENTORY_INCOMPLETE`. The comparison
covers runtime entry names, root JSON/snapshot bytes, and the `page-definitions`
and `page-requests` entries/bytes. It refuses unsafe files, more than 512 observed
entries, files above 16 MiB or more than 64 MiB of compared evidence. It does not
follow historical paths or serialize evidence bytes/hashes. This is not a locked
snapshot, detection of every transient write, or proof that writers are absent.
The same persisted observation can run beside a loaded owner without acquiring
its lease or sending a mutation through its mailbox; it is **not** an owner-bound
eligibility or activity response.

Output excludes raw journals, prompts, outputs, disposition reasons and historical
paths. Do not edit internal files to supply missing mapping. Reusing the original
creation ID preserves its refusal; another ID alone still fails admission.

**Delivery limit:** reviewed archival, one linked continuation, current-owner
eligibility proof and New Page assistance are not implemented by this slice.
There is no archive/apply/reset command to run, and this diagnostic does not yet
unblock the migrated-vault case. No native Ubuntu/Obsidian acceptance, completed
1.7.37 package, publication or real-vault installation is claimed.

### Explicit partial-registration recovery

Para una creación cuyo worktree existe pero cuya Page no se registró, después de revisar sus efectos y autorizar la recuperación:

```text
node CLI recover-page-request --vault ROOT --request-id REQUEST_ID
node CLI inspect-page-request --vault ROOT --request-id REQUEST_ID
```

Se requiere `pageCreationRecovery:1` en la CLI y en el propietario cargado. Se utiliza la petición durable original: mismo `requestId`, `pageId`, datos de requisito e historial; no editar el recibo ni generar otra solicitud. El propietario verifica repositorio, carpeta reservada, rama, registro Git y ausencia de otra Page vinculada. Conserva los errores previos en `recoveryHistory` y registra la Page existente sin ejecutar `git worktree add`, checkout, borrados ni lanzamientos (aunque la solicitud original incluyera `launch`). En recibos antiguos que no conservaron el commit base no se inventa ese dato. La recuperación de un lanzamiento iniciado está excluida.

Las sesiones CLI de Main pueden permanecer abiertas al crear un worktree independiente y al archivar, retirar o eliminar una Page ajena. Las sesiones en la carpeta afectada, rutas no verificables, operaciones de catálogo y ejecuciones no resueltas mantienen sus bloqueos. Merge conserva sus comprobaciones sobre el destino. La actualización del paquete sigue requiriendo su propio procedimiento de inactividad.
