---
name: autooc-runtime
description: >-
  Operar AutoOC desde un agente mediante su CLI instalada: consultar y ejecutar tareas y workflows, editar sus textos, publicar y distribuir versiones de workflows vinculados, crear y revisar páginas/worktrees, gestionar merge y cierre, seguir ejecuciones y diagnosticar bloqueos. Usar cuando el encargo mencione AutoOC, su catálogo, una página de trabajo o sus recibos; conservar las identidades y comprobar capacidades antes de actuar.
---

# AutoOC desde un agente

Si `version` anuncia `inspect-history-reset`, puedes consultar los journals sin
modificar la bóveda: `node CLI inspect-history-reset --vault RUTA_ABSOLUTA`.
`unknown` conserva el resultado desconocido. `blockers` identifica, entre
otros casos, una ejecución no terminada por `runId` (salida 2). `observed` solo
describe los journals: no acredita que el propietario esté inactivo ni autoriza
a borrar archivos. No anuncies un restablecimiento aplicado por esta consulta.

Si la CLI instalada anuncia además `reset-history`, usa `node CLI reset-history
--vault RUTA_ABSOLUTA --review`. Revisa `blockers`, `newlySelected`, `retained`
y `unknown` con el usuario. Tras su confirmación, utiliza la **misma decisión**:
`node CLI reset-history --vault RUTA_ABSOLUTA --apply REVIEW_HASH`. Un hash
caducado exige revisar de nuevo. La CLI autónoma necesita el plugin descargado:
si Obsidian ya posee la reserva, utiliza **Ajustes → Restablecer historial de
AutoOC** en esa instalación. Nunca borres el lock. Un recibo local separa los
journals revisados del historial operativo sin eliminar los originales ni sus
resultados. `already-applied` confirma esa decisión y no afecta a nuevos runs.
Una petición anterior de Page bloqueada conserva su desenlace. Después del
restablecimiento confirmado, crea una Page **nueva** con un `requestId` propio
y reutiliza ese mismo ID al comprobar la idempotencia.

## New Page admission with copied history (1.7.36 candidate)

Use the selected installation's `version` and `help` before acting. Candidate
`create-page` and **New page → New Git worktree** can read foreign disposition
history only for creation-specific independence assessment, never as authority
to resume, release, replace or reuse historical work.

Admission requires exact retained Page/run/definition identity, verified snapshot
hashes, anchored historical identity and verifiable current repository-scoped
resource claims. The requested Page, folder and branch must be fresh and independent.
Unmapped foreign paths, unknown/Main identities, ambiguous/missing/altered evidence,
referenced bindings, related pending effects and reservations remain blocked.
Other unresolved creation requests are conservatively retained as dependency
blockers. A new request/run/source ID alone is not proof.

Inspect the durable receipt. Known history denials have fixed actionable messages
and codes `PAGE_HISTORY_IDENTITY_UNPROVEN`, `PAGE_HISTORY_EVIDENCE_INVALID`,
`PAGE_HISTORY_DEPENDENCY` and `PAGE_HISTORY_RESOURCE_CONFLICT`. Unknown errors keep
a safe fallback. If a conflict appears after preparation, retained Git effects are
not automatically replayed and the Page is not registered. Preserve that request's
identity and inspect its actual outcome before any explicit follow-up.

Do not delete journals, snapshots, locks or reservations, rewrite paths, migrate
decisions, or use `recover-page-request` to bypass historical admission. Existing
recovery and operational applicability checks stay strict. Creation does not
authorize launch or establish a sandbox for trusted Code/external engines.
Build/package checks and mocked UI tests do not establish native Ubuntu acceptance,
publication or real-vault installation.

## Candidate execution-history retention contract

Since 1.7.33, **Settings → AutoOC → Logs → Keep resolved
execution history** persists `retainResolvedExecutions` at the selected host
installation/catalog. It applies to GUI, installed runtime/CLI, standalone
task/workflow/Code-step and Page runs, not the active tab or task working folder.
Genuinely new projects default **off**. Existing catalogs omitting the field
preserve retention **on**. A corrupt/unreadable configuration, or missing primary
with recovery/runtime evidence, is not a new project and must not be overwritten.

Toggling affects **future admissions only**; it never purges or rewrites previous
evidence. Each new journal captures its policy and physical installation identity.
Resumed runs keep that policy; legacy runs without verifiable policy/identity
remain conservatively protected. Durable checkpoints and current/latest output
are written regardless of this preference or `logsEnabled`.

Windows-origin absolute paths in a captured policy remain readable on POSIX.
Reading a copied journal neither consults those original paths nor transfers the
source installation's authority. In both manual and automatic cleanup, only a
newer run from the same physically identified installation and workflow can
supersede the last local output. A later timestamp on foreign evidence cannot.

After successful terminal publication, owner-held maintenance can remove older,
positively resolved opted-out journals when newer output supersedes them. It
retains active/pending/uncertain runs, current bindings/output, abandonment and
disposition snapshots, request/receipt dependencies and recovery references.
Unknown, unreadable, linked/shared or foreign evidence is preserved. A terminal
phase label is insufficient. Verified disposable Page display rows are saved out
before removing their journals/frozen definitions; retained definitions and
catalog tasks/workflows are not deleted. Interrupted/changed evidence requires
fresh inspection, never a blind retry.

**Delete previous history…** is an independent, explicit GUI review/confirmation
available with retention on **or** off. It uses the same owner, identity,
revision/byte/reference checks and may include older retained-policy runs.
Reports distinguish deleted, protected and failed evidence. `historyMaintenance`
in a run summary reports cleanup separately: completed effects are not repeated
or relabeled failed because maintenance could not complete. No automatic CLI
purge command, settings-edit command or direct `data.json` workaround is added.
**Clear projected logs** affects only `.opencode/logs` and is not this operation.

Page archive/remove/delete and package maintenance do not themselves purge
history. Statements elsewhere about keeping history describe those operations,
not indefinite preservation of later eligible resolved runs. Archived/deleted
Page identities and completed removal evidence remain; eligible older execution
rows/journals can be removed separately.

Opening/reopening an Ubuntu vault does **not** require deleting history or
accepting unknown effects. This never bypasses legitimate ownership, package,
continuation or reconciliation checks before execution. Real Ubuntu/Obsidian
opening observations must be recorded separately from synthetic startup fixtures,
build results and ZIP integrity; those checks do not prove native GUI behavior.

## Archived Windows Pages on Linux (1.7.34)

The archived-Page catalog fix is separate from the execution-journal portability
validated in published **1.7.33**. That published build can read copied journals
yet still reject an archived Page's Windows directory or removal-proof paths.
Do not identify the fix by version number alone: verify artifact hashes.

This candidate reads Windows drive-absolute paths on archived Pages, including
deleted-Page history and valid completed worktree-removal evidence. It preserves
the original strings, IDs, assignments and history; it does not migrate paths.
Relative/drive-relative paths and inconsistent removal evidence remain invalid.
Active Pages and terminal reservations retain native-path validation.

Readability does not authorize execution, a terminal, restore, Git, removal,
discard or recovery against the historical location. A Windows path is not a
local Linux destination, even if a lookalike folder exists. Pending removal is
retained for review, never automatically replayed. Native environment, ownership,
session and current-review guards still apply.

For a copied vault, consult the selected installed CLI's absolute `version` and
`help`, then read-only `pages --vault ABS_VAULT`. Diagnose failures on synthetic
copies; do not delete history, rewrite stored paths, erase locks or accept unknown
effects merely to open the vault. Catalog/CLI tests and mocked lifecycle tests
are distinct from real Ubuntu/Obsidian two-opening observations. Record the
baseline and candidate artifact hashes, OS/app versions and actual native results
separately; the journal result alone does not establish this catalog regression.

## Inicio: instalación, alcance y siguiente acción

Esta guía acompaña al paquete; no activa un supervisor ni ejecuta workflows al
leerla. La guía del candidato **1.7.34** incluye Pages archivadas de Windows y
terminal integrada en Ubuntu x64. Una instalación anterior u otra revisión del mismo número puede carecer
de funciones descritas aquí: manda su `version`, su `help` y el propietario cargado.

1. Resuelve el proyecto y lee su `AGENTS.md` e instrucciones aplicables. Recupera
   el encargo autorizado y cualquier `requestId`, `runId` y `pageId` existente.
   Consultar o diagnosticar no autoriza iniciar trabajo, instalar ni recuperar.
2. Identifica la **bóveda anfitriona**, donde residen instalación y catálogo. En
   esta CLI, `--vault` selecciona `<vault>/.obsidian/plugins/auto-oc/`; ejecutar el
   binario desde otra carpeta no cambia esa selección. El plugin admite carpeta
   de configuración personalizada, pero la CLI no ofrece un selector para ella
   ni la descubre automáticamente. No inventes `--config-dir` o `--installation`.
3. Usa la ruta absoluta de esa CLI y consulta primero `version`, `help`, `list`,
   `status` y, si procede, `pages`. Comprueba solo las capacidades necesarias para
   el encargo. Si falta alguna, informa de la incompatibilidad sin ejecutar otra
   operación como sustitución.
4. Selecciona IDs del catálogo, no nombres visibles. Para trabajar en una página,
   conserva `--vault` y añade `--page PAGE_ID`: la carpeta actual de PowerShell y
   la pestaña visible no seleccionan el worktree. `list` es global; para consultar
   ejecuciones de una página usa `status --vault VAULT --page PAGE_ID`.
5. Ejecuta lo solicitado y conserva la identidad devuelta. Con respuesta incierta,
   vuelve a observar esa identidad antes de actuar. Informa de fase, resultado
   confirmado, incertidumbre y siguiente acción; ni exit 0 ni abrir una terminal
   significan por sí solos que el objetivo funcional esté terminado.

Ejemplo de descubrimiento en PowerShell (sustituir la ruta; no inicia tareas):

```powershell
$vaultPath = 'C:\ruta\al\proyecto'
$cliPath = Join-Path $vaultPath '.obsidian\plugins\auto-oc\autooc-cli.cjs'
node $cliPath version
node $cliPath help
node $cliPath list --vault $vaultPath
node $cliPath status --vault $vaultPath
node $cliPath pages --vault $vaultPath
```

En los ejemplos siguientes, `CLI`, `ROOT`, `VAULT` y `ABS_VAULT` son marcadores
de rutas absolutas; sustituye también IDs y hashes por los observados. Entrecomilla
las rutas con espacios. Respeta el orden de opciones mostrado: varios comandos
lo exigen. Los archivos JSON deben ser UTF-8 sin BOM; en Windows PowerShell 5.1
`Out-File` y `Set-Content -Encoding UTF8` no garantizan ese formato. Puedes guardar
el texto con `[IO.File]::WriteAllText($ruta, $json, [Text.UTF8Encoding]::new($false))`.

### Elegir la operación soportada

| Objetivo | Comandos | Capacidad o condición |
| --- | --- | --- |
| Descubrir el contrato | `version`, `help` | Sin parámetros. |
| Consultar catálogo y estado | `list`, `status`, `pages` | `catalogAvailability:1`; `pageSelection:1` para páginas. |
| Iniciar o continuar trabajo | `run`, `resume`, `reconcile`, `stop` | `taskSelection:true`; `--run` obligatorio salvo en `run`; conserva `--page` y `--step` si se usaron. |
| Consultar una petición o ejecución | `inspect-request`, `follow` | `requestInspection:1`; exactamente uno de `--request-id` o `--run`. |
| Editar nombre/prompt de tarea | `export-task`, `edit-task` | `taskEditing:1`, propietario compatible abierto y sin ejecuciones. |
| Editar textos/pasos existentes | `export-workflow`, `edit-workflow` | `workflowEditing:1`; límite anunciado en `workflowEditMaxChangesBytes`. |
| Create a workflow externally | Reviewed importable JSON → UI **Import** | No generic workflow-create/package-import CLI command; see [external authoring](#external-workflow-authoring-and-ui-import). |
| Distribute linked definitions | `share-workflows --vault ABS_VAULT --status` or `--request ABS_REQUEST_JSON` | `workflowSharing:1` and a compatible loaded owner; explicit linking/review, not ordinary package import. |
| Crear página y consultar su alta | `create-page`, `inspect-page-request` | `pageCreation:1`; ID funcional estable, distinto del UUID del buzón. |
| Recuperar la Page reservada tras un alta parcial | `recover-page-request` | `pageCreationRecovery:1`; conserva la solicitud original y exige recuperación autorizada. |
| Revisar o gestionar una Page existente | `review-page`, `page-action` | `pageManagement:1` en CLI y propietario compatible abierto; revisión previa y confirmaciones según acción. |
| Contestar una aprobación pendiente | `approve`, `deny` | Token exacto del intento y decisión autorizada para esa petición. |
| Recuperar publicación fallida antes de efectos | `recover-publication` | Candidato 1.7.28; procedimiento específico descrito abajo, plugin descargado. |
| Revisar o recuperar guardado | `inspect-settings-write`, `recover-settings-write` | La recuperación exige una inspección vigente y decisión autorizada. |
| Recuperar reserva de propietario ausente | `recover-lease` | Token observado; no reanuda trabajo ni resuelve efectos inciertos. |
| Cerrar un intento con efectos desconocidos | `abandon`, `inspect-terminal`, `dispose-terminal` | Inspección y aceptación humana específica; no equivalen a éxito. |
| Revisar o instalar un paquete completo | `maintain-release` | CLI del paquete nuevo extraído aparte; `--install`/`--decisions` modifican la instalación. |

`version.capabilities` enumera comandos; los otros campos anuncian contratos
adicionales. El propietario cargado también debe soportarlos cuando se delega.
La edición de estructura, motores, permisos y programación, Import/Export de
paquetes, Enable/Disable y las preferencias se operan desde la interfaz. Las
acciones de Page documentadas abajo están disponibles con `pageManagement:1`.
Los `export-*` de edición no producen paquetes importables. No escribas `data.json`
para suplir una operación ausente.

Lee la sección correspondiente antes de mutar: [ejecutar](#seleccionar-y-ejecutar),
[editar tareas](#editar-tareas-existentes-por-cli),
[editar workflows](#editar-un-workflow-sin-cerrar-obsidian),
[páginas](#páginas-de-trabajo-y-selección-de-contexto),
[crear página](#alta-de-páginas-por-cli-candidato-de-desarrollo),
[revisar y gestionar Pages](#gestionar-pages-desde-la-cli-candidato-1729),
[seguir peticiones](#cola-reconexión-y-diagnóstico) o
[recuperar publicación](#recuperar-una-publicación-fallida-candidato-1728).
Las recuperaciones y el mantenimiento tienen sus propias precondiciones; no son
pasos rutinarios del inicio.

## Inspecting history after moving a vault (since 1.7.33)

Select the **current local vault**, not the historical paths stored in its runs.
With the complete candidate package, valid Windows drive/UNC and POSIX absolute
history paths remain readable after a copy to another OS or physical location:

```sh
node "/current/vault/.obsidian/plugins/auto-oc/autooc-cli.cjs" version
node "/current/vault/.obsidian/plugins/auto-oc/autooc-cli.cjs" help
node "/current/vault/.obsidian/plugins/auto-oc/autooc-cli.cjs" status --vault "/current/vault"
node "/current/vault/.obsidian/plugins/auto-oc/autooc-cli.cjs" status --vault "/current/vault" --page PAGE_ID
```

Opening AutoOC or consulting status does not migrate history, rewrite paths or
identities, replay tasks, or delete evidence. Journal/snapshot integrity is checked
inside the selected installation's local runtime, without opening source-machine
paths. Keep the associated snapshots with the journals: missing, altered, linked
or logically inconsistent evidence fails closed, including before Page filtering.
If inspection fails, preserve the evidence and diagnose it; do not edit a journal
or delete history to make the vault open.

A historical human disposition preserves the recorded phase, results and
**unknown external outcome**. Its readability is not recovery authorization,
proof of process termination, or proof of current-installation idle safety.
Copied dispositions cannot release retained execution reservations, authorize
resume, or bypass physical installation identities, lease ownership, definition/
binding identity and exact observed revision checks. Recovery still requires its
own supported procedure and specific human authorization; do not repeat an old
decision in the new installation as a workaround. The existing explicit,
confirmed history-deletion option remains optional, never a prerequisite for
inspection. Build/package preparation is not native-platform or desktop-GUI
acceptance evidence.

## New saved integrated CLI tasks with copied history (development candidate)

In Ubuntu, a new saved interactive CLI task with Integrated destination can start
from **Tasks → ▶** or a Page's **Run task here** despite unrelated, valid copied
Windows disposition history. Admission validates the local journal and snapshot
read-only; it does not operationally open, resume, migrate or rewrite the old run.
The new attempt receives its own run identity and uses the selected task/Page cwd.

This does not make a copied decision local authority. Explicit resume,
reconciliation, disposition and retained-reservation release still require their
original physical identity checks. Admission also requires physical applicability
when a disposition resolves a selected/referenced task or workflow binding, the
same workflow identity, or previous work on the same Page (even another source).
A fresh owner or run ID does not authorize that dependent reuse. Active, unfinished, uncertain undisposed,
malformed and unknown-owner work remains guarded; a different task ID alone does
not establish independence from a live or retained reservation. Preserve history
and unrelated claims rather than deleting them to make a task start.

The journal's completed launch acknowledgement means only that the terminal
opened, not that the provider succeeded. Check actual visible input/output and
process exit separately. A Page terminal claim remains until observed exit/close
and successful cleanup; an unobserved session is not proof of release.

## External workflow authoring and UI import

Choose the artifact before opening an editor:

| Artifact | Purpose | Supported destination |
| --- | --- | --- |
| Importable package: `autoOCExport`, `tasks`, `workflows` | Create reviewed definitions with package-local dependency references | AutoOC UI **Import**, including Import in Overview |
| CLI editable export: `workflowId`/`taskId`, `expectedHash`, `definition` | Inspect supported text of an existing catalog definition | Prepare a **separate patch**, then `edit-workflow`/`edit-task`; not UI Import |
| Linked shared collection | Review/version/distribute explicitly linked definitions across projects | [Linked sharing](#distribuir-workflows-vinculados--piloto-1730), not an editable export or a replacement-import shortcut |

There is no generic `create-workflow` or package `import` command in the candidate
CLI. `create-page` creates a workspace, not a workflow. For structural edits to an
existing definition, use WorkFlows; do not rewrite `data.json`. Editing a JSON
package outside AutoOC does not modify an installed definition.

### Minimal package: a manual, disabled delay workflow

Save this complete example as a private UTF-8-without-BOM `.json` file. It needs no
provider, tasks, code, external paths or credentials. Importing is a catalog
mutation, not authorization to run it; `disabled:true` and a manual schedule keep
the example explicitly opt-in.

```json
{
  "autoOCExport": {
    "schemaVersion": "1.6.0",
    "exportedAt": "2026-11-24T00:00:00.000Z",
    "pluginVersion": "1.7.30",
    "name": "Manual delay example"
  },
  "tasks": [],
  "workflows": [
    {
      "exportId": "workflow-delay",
      "name": "Manual delay example",
      "description": "Reviewed delay-only definition; no code or provider calls.",
      "disabled": true,
      "scheduleType": "manual",
      "scheduleTime": "09:00",
      "scheduleDate": "",
      "scheduleDays": [],
      "scheduleMonthDays": [],
      "scheduleIntervalValue": 10,
      "scheduleIntervalUnit": "minutes",
      "handoffBranch": false,
      "handoffOutput": true,
      "steps": [
        {
          "id": "wait",
          "stepKind": "delay",
          "name": "Wait one second",
          "delayValue": 1,
          "delayUnit": "seconds",
          "codeAllowVault": false,
          "codeAllowFiles": false,
          "codeAllowTerminal": false,
          "transitions": []
        }
      ]
    }
  ]
}
```

Use the actual authoring time/version for a real package. `pluginVersion` is
provenance, not capability negotiation. The header's `schemaVersion` is the export
schema, **not** the plugin version: this candidate accepts `1.0`, `1.4.0`,
`1.5.0`, `1.6.0` and `1.7.0`; prefer `1.6.0` for ordinary current definitions
and require `1.7.0` for nested workflows. Check the target plugin's support first.

The export interfaces include `autoOCExport.schemaVersion`, `exportedAt` and
`pluginVersion`, both root arrays, and each workflow's `exportId`, nonempty `name`,
schedule fields and `steps`. Keep these interface-complete fields even where the
preview validator is permissive: it does not validate every header/schedule field,
and the importer supplies defaults for omitted schedules. Validation alone is not
proof of safe code, permissions, provider availability or a runnable definition.

### Dependencies, transitions and permissions

- Give every task/workflow a unique nonempty `exportId` within its collection;
  these are **package-local** references, not runtime/catalog IDs. Use nonempty
  unique step `id` values within each workflow. Do not copy runtime bindings,
  journals, status/output/history, Page IDs, secret values or private host paths.
- A `stepKind:"task"` step uses `taskExportId` matching an included
  `tasks[].exportId`. Include every referenced task, not just its visible name.
  Each task needs `exportId`, `name`, nonempty `prompt`, an explicit supported
  `taskKind`, schedule fields and export fields `useRalphLoop`, `forceModel`,
  `agent`; prefer exporting a representative task through the UI to preserve its
  kind-specific contract. Current kinds are `opencode`, `opencode2`, `codex`,
  `copilot`, `code`, `cli`; availability still depends on the target candidate.
  Review models/agents/defaults after import: not every provider's model is portable.
- Use explicit `transitions` arrays. Each `toStepId` names a step in the **same**
  workflow; `mode` is `default`, `force`, `eval` or `conditional`. An `eval`
  transition requires `evaluatePrompt` and calls a model when run; a `conditional`
  transition requires a JavaScript `condition`. Keep an entry with no incoming
  transitions. `transitions:[]` explicitly terminates the example; omitted
  transitions can receive legacy linear defaults, so do not omit them by accident.
- For nesting, change the header to `schemaVersion:"1.7.0"` and include the full
  child/descendant workflow and task closure. A `stepKind:"workflow"` step uses
  `workflowExportId` matching an included `workflows[].exportId`, never a catalog
  `workflowId`. Children can appear before or after parents. Missing/ambiguous
  references, recursive cycles and more than 16 levels are rejected; the runtime
  also bounds expanded plans to 10,000 internal steps. See [nested workflows](#workflows-anidados-candidato-de-desarrollo).
- Review every reachable Code task/step and transition as trusted code.
  `codeAllowVault`, `codeAllowFiles`, `codeAllowTerminal` are explicit capabilities,
  not a security sandbox; leave them false unless individually authorized.
  The delay example grants none and executes no code. Also review provider/tool
  permissions, `copilotAllowAllTools`, interactive modes, working directories,
  branch effects and schedules of **tasks as well as workflows**. A manual parent
  does not make a separately scheduled task manual. Do not enable
  `requiresAutoOCSecrets` to request credentials: that historical dependency is
  rejected by current hosts.

### External editor → reviewed import

1. Author a new package, or use the UI's ordinary Export to obtain a representative
   package and edit a separate copy. CLI `export-workflow`/`export-task` is **not**
   this package export. Parse the JSON locally; review every dependency, prompt,
   script, permission and schedule before handing it to the target installation.
2. In the authorized, loaded AutoOC UI, open **Import** (also available in Overview),
   select the JSON file and inspect the preview. Fix all errors and review every
   warning before confirming **Import**. This is the supported validation/import
   path, not a request to call internal plugin methods or write catalog storage.
3. Inspect the imported definitions in Tasks/WorkFlows and obtain their actual
   catalog IDs with `list --vault ABS_VAULT`. Import creates new task/workflow
   identities, resolves package references and may rename duplicate names; it
   does **not** patch an existing definition in place. Reimporting can create
   additional copies. Existing executions/history are not transferred by the file.
4. Confirm dependencies, transitions, activation, schedules, permissions and local
   provider settings after import. Definitions are in the shared catalog visible
   to all Pages, not private to the currently selected Page. Keep the example
   disabled; enabling or running it requires its own authorization.

For an existing workflow's text, use the CLI path below instead of reimporting.
For structure/providers/permissions/schedules, use the supported editor, or review
a separately imported new definition without assuming replacement. Linked sharing
has a distinct explicit mapping/review contract for preserving existing identities.

## Editar tareas existentes por CLI

Require `taskEditing:1`, `export-task` and `edit-task` in the selected CLI and a
compatible loaded Obsidian owner, with no active executions. A newer CLI does not
upgrade the owner. Export is a read of the persisted catalog; submission requires
the loaded owner. An unsaved UI change can legitimately cause a hash conflict.

Only shared-task `name` and `prompt` are editable. The change affects **every**
workflow referencing that task, not a Page-local copy. It preserves identity,
history, provider/model, schedules and permissions. Reusable Code task `code` is
not supported here; an existing workflow Code step uses `edit-workflow`.

Example patch shape (replace the marker with the observed export hash):

```json
{"expectedHash":"HASH_FROM_EXPORT","changes":{"name":"Review","prompt":"Review the changes."}}
```

PowerShell preparation, using the absolute `$cliPath` and `$vaultPath` resolved at
startup. Replace the task ID and choose a private **existing absolute directory**;
use new filenames for each export/patch. Do not run this against an unauthorized
catalog. The UTF-8 writer below explicitly omits the BOM.

```powershell
$taskId = 'CATALOG_TASK_ID'
$editDir = 'C:\private\autooc-edits'
$taskExportPath = Join-Path $editDir 'task-before.json'
$taskPatchPath = Join-Path $editDir 'task-patch.json'
node $cliPath export-task --vault $vaultPath --task $taskId --out $taskExportPath
if ($LASTEXITCODE -ne 0) { throw 'Task export failed; stop.' }
$taskExport = Get-Content -LiteralPath $taskExportPath -Raw | ConvertFrom-Json
if ($taskExport.taskId -ne $taskId) { throw 'Unexpected task identity.' }
$taskPatch = @{
  expectedHash = $taskExport.expectedHash
  changes = @{ name = 'Review'; prompt = 'Review the changes.' }
}
if (Test-Path -LiteralPath $taskPatchPath) { throw 'Choose a new patch filename.' }
[IO.File]::WriteAllText($taskPatchPath, ($taskPatch | ConvertTo-Json -Depth 10), [Text.UTF8Encoding]::new($false))
```

Review the separate patch before the following **explicit mutation**:

```powershell
node $cliPath edit-task --vault $vaultPath --task $taskId --patch $taskPatchPath
```

Inspect the returned task identity/hash. Unlike execution commands, this
candidate's edit wrapper does **not** emit `event:submitted` or return a request ID
on success. An uncertain-response error includes `requestId`; preserve that
mailbox UUID (not an SDLC request ID). A nonzero exit, timeout or lost response is
**not** permission to resubmit. When that UUID is available, inspect it:

```text
node CLI inspect-request --vault ABS_VAULT --request-id REQUEST_UUID --include-output true
node CLI follow --vault ABS_VAULT --request-id REQUEST_UUID --include-output true
```

Read `acceptance`, `receiptStatus` and `state`, not just exit status. In this
candidate `--include-output true` does not expose the edit-specific result/hash
or error; use the original response and fresh export for text verification.
If the client was killed before reporting a UUID, preserve its logs and seek
read-only correlation of the existing request; do not invent an ID or resubmit.
No receipt/unknown outcome means stop and diagnose, not another edit.
After a confirmed save, export to a **new** file and compare persisted text/hash:

```powershell
$taskAfterPath = Join-Path $editDir 'task-after.json'
node $cliPath export-task --vault $vaultPath --task $taskId --out $taskAfterPath
if ($LASTEXITCODE -ne 0) { throw 'Task read-back failed.' }
$taskAfter = Get-Content -LiteralPath $taskAfterPath -Raw | ConvertFrom-Json
if ($taskAfter.taskId -ne $taskId -or $taskAfter.definition.name -cne 'Review' -or $taskAfter.definition.prompt -cne 'Review the changes.') { throw 'Task read-back differs; inspect before acting.' }
```

Compare `taskAfter.expectedHash` with the confirmed save's `definitionHash`; a
later authorized edit can explain a difference, but never overwrite it blindly.
Changes are limited to 2 MiB serialized UTF-8 JSON (including escapes), the patch
file to 3 MiB. Check the owner's announced limit as well. On stale hash, re-export
and review; on active execution, wait. Never edit `data.json` or retry automatically.

## Diagnóstico de fallos de publicación (candidato local 1.7.28)

`inspect-request` y `follow` pueden incluir `diagnostics[].failure` para los intentos
observados por este candidato. Contiene etapa, clase de error, código de sistema
permitido, motivo catalogado y hasta ocho ubicaciones de código (archivo conocido,
línea y columna). No incluye mensajes arbitrarios, rutas privadas, nombres de
funciones, prompts, resultados ni secretos. `reason:unclassified` declara que el
texto se omitió; no significa que el error haya sido resuelto.

Las etapas distinguen validación, lectura, proyección y guardado del catálogo,
historial, publicación del host, adopción GUI, refresco visual y publicación del
recibo. Una etapa no clasificada aparece como `execution`. Los diagnósticos usan
la persistencia auxiliar de timings, independiente de catálogo y recibos; un fallo
de esa persistencia nunca cambia el resultado ni autoriza repetir efectos.

La consulta vuelve a sanear los campos leídos. Los históricos conservan su formato;
la ausencia de `failure` en un intento anterior no acredita ausencia de error.
No se pueden recuperar excepciones ya descartadas por versiones anteriores.
El mensaje público genérico y los estados de recibos/journals se mantienen.
La definición y los permisos de tareas/workflows no cambian; no añadir estos
campos de diagnóstico a paquetes importables o instrucciones de los creadores.

## Recuperar una publicación fallida (candidato 1.7.28)

`recover-publication` continúa **el mismo intento** cuando falló la publicación
del progreso antes de los efectos de un paso Code. No es recuperación genérica
de cualquier `failed`, ni una consulta: ejecuta los pasos Code pendientes.
Usarlo solo si está anunciado en `capabilities` y el encargo autoriza continuar
esa ejecución tras revisar su evidencia. Descargar AutoOC antes; no se delega
al propietario abierto ni se salta una reserva existente.

```text
node CLI recover-publication --vault VAULT --workflow WORKFLOW_ID --run RUN_ID --revision REVISION --journal-sha256 JOURNAL_SHA256 --definition-hash DEFINITION_HASH
```

Mantener exactamente ese orden. No admite `--task`, `--step` ni `--page`: no usarlo
para un intento de página o tarea individual. Obtén el run y su revisión mediante
`status`; del journal exacto `runtime/RUN_ID.json`, lee únicamente las identidades,
`revision`, `definitionHash` y la evidencia necesaria. Calcula SHA-256 de sus bytes
sin reserializarlo. Ambos hashes se pasan como 64 caracteres hexadecimales en
minúsculas. `definitionHash` es el del journal, **no** `expectedHash` de exportación:
representan contratos diferentes. No inventar hashes ni editar el journal.

El runtime exige el vínculo original del catálogo, la misma definición y revisión,
todos los pasos anteriores completados con resultado satisfactorio y al menos un
turno Codex con resultado durable. El último paso debe registrar exactamente el
fallo de publicación anterior a efectos y carecer de evidencia de ejecución. Todas
las rutas restantes deben avanzar por pasos Code pendientes: sin volver a pasos
completados, tareas de proveedor, evaluaciones de modelo ni workflows anidados.
Si falla una comprobación, conservar el bloqueo; no hacer `run` como sustituto.

Antes de reabrir el paso guarda y verifica los bytes originales en
`runtime/publication-RUN_ID-REVISION-HASH.snapshot`. Conserva `runId` y resultados
previos, y ejecuta lo pendiente sin repetir el turno Codex. Devuelve `runId`,
`revision` y `phase`; exit 0 solo si queda `completed`, 1 en otro resultado.
Una respuesta perdida exige inspeccionar de nuevo: no repetir la orden ni aceptar
un resultado funcional por el mero hecho de que el checkpoint esté completado.

## Cola, reconexión y diagnóstico

Consultar `version` y `help` del paquete instalado: las nuevas consultas requieren
`requestInspection:1`; `phaseTimings:1` anuncia diagnóstico numérico. Los paquetes
anteriores pueden consultarse con una CLI compatible, pero no adquieren nuevas
capacidades de recepción por ejecutar la CLI del candidato.

El plugin atiende el buzón con temporizadores Node y notificaciones de archivos.
Conserva la aceptación durable antes de efectos y la caducidad de 30 segundos.
Suspender el proceso o bloquear su event loop sigue pudiendo impedir la atención;
no confundir una pérdida de heartbeat con ejecución ausente ni repetir el trabajo.

`run` delegado emite por stderr un evento JSON `submitted` con el `requestId` UUID
antes de esperar progreso. Conservar ese ID y el `runId` cuando aparezca. Los eventos
`progress` mantienen su formato; los consumidores deben distinguir el campo `event`.

```text
node CLI inspect-request --vault ROOT --request-id REQUEST_UUID
node CLI follow --vault ROOT --request-id REQUEST_UUID --timeout-ms 30000
node CLI inspect-request --vault ROOT --run RUN_ID
node CLI follow --vault ROOT --run RUN_ID --include-output true
```

Son operaciones de solo lectura: no lanzan, reanudan, reconcilian, cancelan ni
recuperan reservas. SIGINT en `follow` solo interrumpe la observación. Un timeout
devuelve `waitTimedOut:true`: se puede volver a **consultar la misma identidad**.
Selecciona exactamente `--request-id` o `--run`, nunca ambos. `--timeout-ms` solo
existe en `follow`: de 0 a 86.400.000 ms, con 30.000 ms por defecto.
El `requestId` de este buzón es distinto del ID funcional de `create-page`, que se
consulta con `inspect-page-request`.

- `not-accepted`: rechazo durable, sin efectos de esa solicitud.
- `running`: recibo aceptado y propietario accesible; no acredita que el proveedor
  esté produciendo salida en ese instante.
- `finished`: recibo terminal o resultado terminal del journal confirmado; revisar
  `checkpoint.phase`, `receiptStatus` y `resultAvailable`, no asumir éxito.
- `unknown`: petición pendiente sin aceptación demostrada, propietario perdido,
  falta de evidencia o efectos inciertos. Nunca es permiso para lanzar otra vez.

`acceptance` distingue pending/rejected/accepted/unknown. La CLI de consulta devuelve
código 2 ante incertidumbre o timeout, 1 ante rechazo/fallo, 130 al interrumpir el
seguimiento y 0 en las demás consultas. `--include-output true` entrega únicamente
resultados de pasos ya guardados en un journal terminal sin efectos inciertos;
tratarlos como contenido privado. Por defecto solo se devuelven identidades y estado.

`diagnostics` contiene intentos medidos en `runtime/timings/`: espera de cola,
`settingsQueue`, `settingsSave`, `code`, `provider` y `evaluation`. Cada fase tiene
count/totalMs/maxMs/active. `spans` identifica cada ejecución de paso Code o llamada
al proveedor por stepId, índice, inicio y durationMs, sin su contenido. Conserva
hasta 256 entradas por intento; droppedSpans informa de las omitidas y los totales
siguen incluyendo todas. `finished:false` o active>0 son mediciones parciales,
no prueba de actividad actual tras perder al propietario. Las fases pueden solaparse
(p. ej., guardar identidad durante el proveedor): no sumar sus tiempos como total.
Los intentos de reanudación quedan separados; los paquetes anteriores no tienen
estos datos. La telemetría es auxiliar, no un journal ni una fuente de decisiones;
un fallo de escritura de métricas no autoriza repetir efectos. Una lectura no
disponible devuelve diagnosticsUnavailable sin ocultar el estado del recibo.

No registra prompts, scripts, rutas, nombres, resultados ni mensajes del proveedor.
El candidato 1.7.28 añade únicamente la clasificación saneada `failure` descrita arriba.
El tiempo de proveedor incluye la espera del adaptador y sus aprobaciones; Code
incluye su reconciliación de archivos. Los guardados incluyen la preparación,
validación y escritura; settingsQueue mide la cola del SettingsWriter.


## Alta de páginas por CLI (candidato de desarrollo)

Requiere `pageCreation:1` en CLI y propietario. Consultar primero `version` y `help`
de la instalación seleccionada. `create-page --vault ROOT --request REQUEST_JSON`
acepta un JSON regular de hasta 60 KB; las tres rutas son absolutas al invocar
`node CLI`. `inspect-page-request --vault ROOT --request-id ID` consulta el recibo.

Campos: `requestId` estable, `name`, `objective` opcional y `mode` (`create`, `link`
o `folder`). `create` exige `repository`, `branch` nueva y `base`; los otros modos
exigen `directory` existente. Git conserva el checkout principal y staging.
`allowGitignoreUpdate` vale false por defecto; true autoriza la exclusión necesaria
en ese repositorio. También se respeta su aceptación previa guardada. No activa
worktrees: esa preferencia debe estar habilitada previamente en Settings para
`create` y `link`; `folder` no requiere Git ni dicha preferencia.

Para preparar un requisito y lanzar trabajo desde una tarea/workflow, añadir
`launch: {"workflowId":"ID"}` o `launch: {"taskId":"ID"}` a la petición. Usar el ID
del catálogo compartido. La recepción durante una ejecución devuelve `queued`,
`created:false` y una identidad reservada de página, no una ejecución terminada.
El padre continúa; el propietario crea y lanza una sola vez cuando los runs de
los que depende hayan terminado correctamente y la instalación esté inactiva.
Fallo, cancelación o incertidumbre del padre bloquean la petición. No esperar al
hijo dentro del padre ni sustituir este recorrido por un `run` recursivo.

Con propietario Obsidian, la cola se atiende mientras ese plugin sigue abierto.
Un propietario CLI autónomo atiende estas peticiones durante sus tareas y procesa
la cola después de completar su ejecución principal, en el mismo proceso. No hay
daemon ni transferencia automática a otro host. Sin propietario, `create-page`
procesa su petición en primer plano. Se conservan los límites y la exclusión.

La respuesta incluye `requestId`, `pageId`, `status`, `created`, carpeta/datos Git
observados, runs de los que depende y `launchRunId`/`launchPhase` cuando existen.
Exit 0 puede significar recepción en cola: mirar `status` y `created`. Exit 1 indica
rechazo/resultado pendiente de revisión o hijo fallido. La inspección es de lectura
y no modifica el estado. Nunca inferir que el requisito terminó por tener página.

### Independent creation and genuine conflicts (development candidate)

New Page in the UI, CLI requests delegated to a loaded owner, and standalone
`create-page` use the requested folder's resource scope. An unrelated archived
Page with a missing folder and retained uncertain execution does not require
recovery before creating a Page with its own folder and branch. The old Page,
history and journal are preserved; archiving alone does not release its resources.
Physical aliases and overlapping folders remain reserved, including missing paths
whose existing ancestry resolves to an occupied resource. Unresolvable identities
fail safely rather than being treated as proof of independence.

Directory, branch and terminal conflicts identify the owning Page (or Main
workspace), resource and supported next action in the UI alert. CLI receipts
retain `errorCode` and `diagnostic: {pageId, directory}`; resource conflicts also
include `errorMessage` with that guidance. Choose an independent folder/new branch;
link an existing independent worktree instead of recreating its branch. For a
terminal claim, close its session and confirm its actual exit through Page controls.
Do not delete reservations, edit journals, abandon old runs, or recover an unrelated
Page merely to create another one.

This is creation admission, not proof that a run stopped or permission to launch
through another owner. The execution lease, catalog-write serialization and
preparation reservation remain enforced. Live owner work can hold preparation;
CLI requests keep the existing durable queue and successful-parent barrier.
A failed or uncertain explicit parent still blocks its child before Git effects.
Unknown/Main journal uncertainty and incomplete writes keep their strict checks.
Global maintenance, installation/update, recovery and Page management still require
their original idle proofs. Optional `launch` is a separate execution admission.

Reintentar con el mismo `requestId` y los mismos parámetros conserva la identidad;
otro contenido con ese ID se rechaza. Tras perder una respuesta, consultar antes.
Después de reiniciar no se procesan peticiones antiguas automáticamente. Un reenvío
explícito permite continuar `queued`, `environment` (Git terminó, falta registro)
o `created` (falta el lanzamiento), tras validar nuevamente el entorno. Un estado
`preparing`, `launching` o `needs-review` conserva efectos inciertos; no reenviarlo
con otra identidad ni borrar reservas o entornos. Si existe `launchRunId`, usar
status y las operaciones oficiales de esa ejecución antes de decidir cómo seguir.
Un bloqueo previo a efectos por consentimiento/configuración requiere corregir la
causa y una nueva petición revisada; no es un reintento de una operación incierta.

`requirementId` y `requirementText` opcionales transportan una versión explícita del
requisito. Si se envía `requirementText`, también es obligatorio `requirementId`.
`allowGitignoreUpdate:true` solo se admite en modo `create`, no en `link` o `folder`.
El texto queda en `.autooc/requirement.md` dentro de la página, con hash;
los prompts AI reciben la referencia y Code puede leerla con `codeAllowVault:true`.
Si el archivo cambia, la ejecución se rechaza. El archivo puede quedar sin seguimiento;
no se hace commit, copia de secretos ni preparación de dependencias. La salida CLI
no vuelca el objetivo ni el requisito. Estos campos son de petición/estado local,
no campos nuevos del JSON importable de tareas o workflows. No ampliar permisos.

## Selección coherente de Codex (candidato de desarrollo)

`codexPath` selecciona la misma instalación para App Server, terminales manuales,
tareas CLI interactivas, workflows, consulta de modelos y creador IA. Una ruta
explícita manda. Un nombre se busca primero en PATH; `codex` admite después
ubicaciones conocidas y, al final, el ejecutable incluido con la aplicación.
En Windows se resuelve el shim npm al binario nativo de esa misma instalación.
No se cambia de instalación por incompatibilidad ni se editan catálogos al detectar.

Settings > Harnesses > Codex CLI muestra la ruta efectiva compartida. Check version
consulta explícitamente versión y ayuda de ese ejecutable; App Server anunciado
no acredita login ni ejecución real. Abrir Settings no consulta el proveedor.
Un shim Windows sin binario nativo no se lanza como proceso App Server.

`taskKind: "codex"` sigue usando App Server: `interactiveTerminal: false` o ausente
significa segundo plano sin aplicación gráfica; `true` abre además la conversación
en la aplicación y conserva las aprobaciones y espera del resultado del turno.
La terminal es otra modalidad: `taskKind: "cli"`, `cliProvider: "codex"`,
`interactiveTerminal: true`; conserva su contrato de confirmar solo el lanzamiento.
No convertir modos ni modelos de tareas existentes; no hay un modo Codex global.
No generar rutas de ejecutable como campos de tarea/workflow. Cerrar Obsidian no
traspasa una ejecución del plugin a la aplicación. Verificar candidato e instalación
antes de atribuir este cambio a una entrega con el mismo número de versión.

## Gestionar Pages desde la CLI (candidato 1.7.29)

Comprobar `pageManagement:1` en la CLI y utilizar un propietario AutoOC compatible
abierto en Obsidian. Estos comandos no tienen ejecución autónoma con Obsidian
cerrado: si falta el propietario o su capacidad, detenerse con el diagnóstico,
sin escribir `data.json` ni sustituir la acción por Git directo.

Usar `--vault` para la bóveda anfitriona y el `pageId` devuelto por `pages`.
Main no es una Page gestionable. La revisión no inicia tareas, no archiva ni
fusiona. Puede responder durante trabajo activo y mostrar sus bloqueos.

```text
node CLI review-page --vault ROOT --page PAGE_ID --kind merge
node CLI review-page --vault ROOT --page PAGE_ID --kind merge --target ABS_TARGET
node CLI review-page --vault ROOT --page PAGE_ID --kind finish
node CLI review-page --vault ROOT --page PAGE_ID --kind discard
node CLI review-page --vault ROOT --page PAGE_ID --kind delete
```

Leer `page`, `review`, `sessions`, `reviewHash` y `requestId` de la respuesta JSON.
En merge, elegir `review.target.directory` o revisar de nuevo con una de las
carpetas de `review.targets`; no asumir que Main workspace utiliza la rama `main`.
En finish, distinguir `archiveBlockers` de `removalBlockers`.
For delete, read `review.mode`: `normal`, `exceptional-only`, or `prohibited`,
structured `reasons`, full `affectedCount` and bounded `affectedAttempts`
(run IDs/phases/reasons, never private task content). Normal deletion accepts
resolved non-uncertain completed/failed/abandoned history without a reason.
Exceptional-only accepts terminal historical uncertainty with proven inactivity;
worktree Pages require confirmed completed retirement. Main, non-archived Pages,
unfinished/live work, pending sessions/reservations/removal, unknown inactivity or
missing/inconsistent evidence remain prohibited. A terminal label alone is not
proof that processes ended; no recovery, admission or retirement guard is relaxed.
`truncated:true` indica que se acortaron listas o detalles para el transporte;
consultar los recuentos completos y revisar los archivos en su carpeta si hace
falta. La truncación nunca reduce las comprobaciones que vincula el hash.

Después de revisar y con autorización para la acción, escribir un JSON UTF-8
sin BOM y ejecutarlo mediante:

```text
node CLI page-action --vault ROOT --request ABS_ACTION_JSON
```

Campos comunes: `pageId`, `action`, `reviewHash`. Copiar el hash superior de la
revisión correspondiente; no inventarlo ni reutilizarlo tras cambios.

| `action` | Revisión `--kind` | Campos adicionales obligatorios |
| --- | --- | --- |
| `merge-start` | `merge` | `targetDirectory` observado. Aplica el merge sin completar su commit. |
| `merge-complete` | `merge` | `targetDirectory` observado. Revisar, resolver, preparar y probar antes. |
| `merge-abort` | `merge` | `targetDirectory`, `confirmLoss:true`; aceptación explícita de perder resoluciones. |
| `archive` | `finish` | Ninguno; conserva carpeta, rama e historial. |
| `remove-worktree` | `finish` | `sessionsClosed:true`; Page ya archivada, carpeta limpia y procesos externos cerrados. Conserva rama e historial. |
| `discard` | `discard` | `branchName` exacto, `confirmLoss:true`, `sessionsClosed:true`; autorización explícita de pérdida de archivos y rama. |
| `delete` | `delete` | `confirmDelete:true`; exceptional-only additionally requires `force:true` and a non-blank single-line `reason` (at most 1000 characters). Removes only the archived catalog entry; keeps original uncertainty/phases, logs and retirement evidence in Deleted page history. No folder, branch, closure record or other Page is removed. Older eligible resolved runs follow the separate history policy. |

Ejemplo de archivo de acción (sustituir valores por la revisión real):

```json
{
  "pageId": "PAGE_ID",
  "action": "merge-start",
  "reviewHash": "HASH_DE_LA_REVISION",
  "targetDirectory": "CARPETA_ABSOLUTA_DEL_DESTINO"
}
```

Una acción vuelve a revisar Page, Git, destino y sesiones; si cambian, obtener
otra revisión. Only the delete JSON accepts `force:true` with a reason for the
historical exception above; there is no CLI `--force` flag or standalone route.
Delete hashes cover the complete attempt/journal and relevant activity/session/
reservation evidence before presentation truncation. No automatic terminal closure or
requester exemption is provided. No hay cierre automático de terminales ni exclusión
del agente solicitante. Una terminal del agente puede bloquear su propio merge
o la retirada de su carpeta: entregar el diagnóstico al operador o continuar
desde un contexto autorizado que no ocupe esa carpeta. No detener el workflow
padre, cerrar la propia sesión ni confirmar procesos cerrados para desbloquearse.
Main puede permanecer abierto durante el archivo o retirada de otra Page
independiente; merge mantiene los controles del destino.

Conservar el UUID del buzón emitido como `event:submitted` en stderr y el
`requestId` de la respuesta. Ante timeout, interrupción o fallo:

```text
node CLI inspect-request --vault ROOT --request-id REQUEST_ID --include-output true
node CLI follow --vault ROOT --request-id REQUEST_ID --include-output true
```

Leer `pageManagement` en el recibo. `applied:true` acredita esa acción, no el
cierre completo del requisito ni las pruebas funcionales. Después, revisar de
nuevo la Page; tras delete, comprobar su ausencia en `pages`. Un recibo fallido
o desconocido puede tener efectos parciales: no enviar otra solicitud ni otro
merge por inferencia. `Check removal`, `Keep worktree after review` y las
recuperaciones de retirada interrumpida mantienen sus flujos de interfaz;
no usar una nueva acción de retirada como recuperación.

## Páginas de trabajo y selección de contexto

Dashboard incorpora Main workspace y páginas con carpeta propia. El botón O junto a
Dashboard abre Overview; Dashboard vuelve a la última página de trabajo visitada.
Overview no ocupa una pestaña en la fila de páginas. Tasks y
WorkFlows siguen siendo el catálogo global. Todas las páginas muestran automáticamente
el mismo Dashboard de áreas, tareas, workflows y pasos de Main workspace, sin seleccionar
enlaces ni importar copias. Las definiciones nuevas también aparecen automáticamente.
Cada página muestra únicamente sus resultados, logs e historial; editar una definición
afecta al catálogo compartido. Open controls permite Run task here o Run workflow here;
seleccionar un paso ofrece ejecutar su workflow completo. Para una tarea interactiva,
el candidato 1.7.28 añade **Run this task only** como ejecución independiente de
esa página, descrita al final de esta guía. Los campos locales
históricos taskIds/workflowIds se conservan por compatibilidad y ya no filtran el Dashboard.
Overview permite consultar actividad/logs, navegar y eliminar una página archivada
con actividad resuelta mediante Delete page; los controles de ejecución
y confirmación de sesiones están en cada página. La creación de páginas se abre
desde Main workspace u otra página mediante + New page; el usuario elige su nombre.
Main workspace muestra la carpeta de trabajo predeterminada y su rama Git actual,
consultada al abrir la vista o pulsar Refresh branch. Distingue Detached HEAD,
carpeta sin repositorio y errores de consulta; no cambia de rama. Una tarea con
carpeta propia conserva esa configuración. Los IDs internos main/general no cambian.
Los worktrees se habilitan expresamente en Settings > Execution > Git worktrees
(developers), apagado por defecto. Activarlo no prepara carpetas ni Git.
Existing folder usa directamente esa carpeta, sin crear una rama ni aislar archivos.
El formulario y la página lo explican; New Git worktree crea el entorno independiente.
La creación pide repositorio, rama y base; avisa antes de añadir
`/.autooc/worktrees/` a `.gitignore` y admite recordar la aceptación por proyecto.
No hace staging, commit, instalación de dependencias ni copia de secretos.
Al vincular un worktree existente, el repositorio se obtiene del registro de Git;
se admiten también worktrees de un repositorio bare. La carpeta de metadatos Git
no se interpreta como si siempre fuera una carpeta .git dentro del proyecto.

Cada ejecución de página congela su definición, carpeta y objetivo; conserva su
journal y resumen local sin proyectar resultados en la definición global.
Las tareas sin workingDirectory heredan la carpeta. Se rechazan rutas fijas
externas, cambios de rama de tarea y handoffBranch. Code conserva sus permisos
explícitos: su API vault opera sobre archivos de la carpeta de página, no sobre
app.vault de la bóveda anfitriona. No se reescriben rutas incluidas en scripts.
Los archivos no versionados, dependencias, servicios y puertos se preparan aparte.

CLI abierto desde una página mantiene su carpeta al cambiar de pestaña.
Antes de abrir una nueva sesión comprueba la misma identidad de carpeta,
repositorio y rama vinculada que una ejecución de workflow. Si se cambió de rama
fuera de AutoOC, hay que revisar el entorno; no se abre una CLI sobre otra rama
silenciosamente. Recuperar una terminal ya abierta solo muestra esa sesión.
Las sesiones integradas se asocian a su página y a una reserva concreta. Volver
a la página selecciona su terminal sin iniciarla de nuevo; CLI recupera la sesión
viva y Open terminal permite consultar su salida. La carpeta de la sesión no cambia.
La salida nativa y el cierre confirmado liberan automáticamente esa reserva, después
de publicar cualquier ejecución en curso. Un fallo de guardado conserva la reserva.
Perder la conexión, ocultar el panel o desacoplar la terminal no acredita el cierre.
Las ventanas externas y las sesiones cuya observación se perdió al reiniciar requieren
Confirm session ended, tras cerrar también sus procesos externos. La confirmación
no mata procesos y no se admite mientras la sesión siga observada como abierta.
No hay reconexión automática a una terminal de una instancia anterior de Obsidian.
La evidencia nativa corresponde al proceso de la terminal y su cleanup; no descubre
servicios que un agente haya lanzado por separado. Su gestión sigue siendo explícita.

Dos escritores con contexto de página pueden usar Main workspace y un worktree
interior si Git confirma raíces registradas distintas y la carpeta interior está
ignorada. Carpetas normales anidadas, alias de la misma raíz y errores de inspección
mantienen la exclusión. Las políticas exclusivas y las ejecuciones generales sin
contexto de página conservan sus restricciones; este contrato no es un sandbox.
Las tareas interactivas en páginas se admiten solas o en un workflow de un solo
paso y crean la misma reserva antes de abrir la terminal. Una apertura no autoriza
pasos posteriores que escriban mientras la sesión sigue viva. Los workflows
mixtos con terminales interactivas se rechazan antes de comenzar.
Default CLI task mode inicializa tareas nuevas: no convierte tareas antiguas en
interactivas ni crea reservas de terminal para ejecuciones en segundo plano.
Se respeta interactiveTerminal; taskKind cli siempre requiere modo interactivo.
Un workflow antiguo con un único paso taskId y sin stepKind conserva su soporte.

La CLI del candidato anuncia pageSelection:1. Los comandos existentes, sin --page,
continúan en Main workspace con sus carpetas de tarea y comportamiento previo.
--page main es un alias explícito de ese comportamiento. Las programaciones no cambian.
La carpeta de la consola y la página visible en Obsidian no seleccionan un contexto.

`pages --vault ROOT` lista los IDs y carpetas configuradas, incluyendo Main workspace.
No crea páginas ni consulta Git; la rama mostrada es la registrada en la configuración.
No publica objetivos, prompts ni resultados. `status --vault ROOT --page PAGE_ID`
muestra los journals de esa página. ROOT siempre identifica la bóveda que contiene
la instalación y el catálogo, no la carpeta del worktree.

Para ejecutar fuera de los botones, añadir `--page PAGE_ID` a run/resume/reconcile/stop,
manteniendo --workflow o --task y, donde corresponda, --run. Usar los IDs de `pages`,
no sus nombres visibles. Ejemplos con los mismos marcadores CLI/ROOT de esta guía:

```text
node CLI run --vault ROOT --workflow WORKFLOW_ID
node CLI run --vault ROOT --workflow WORKFLOW_ID --page PAGE_ID
node CLI run --vault ROOT --task TASK_ID --page PAGE_ID
node CLI status --vault ROOT --page PAGE_ID
node CLI resume --vault ROOT --workflow WORKFLOW_ID --run RUN_ID --page PAGE_ID
node CLI stop --vault ROOT --workflow WORKFLOW_ID --run RUN_ID --page PAGE_ID
```

Un ID desconocido, Overview, una página archivada al iniciar trabajo o un contexto
incompatible producen rechazo, sin ejecución alternativa en Main workspace.
--step sigue disponible en Main workspace; las páginas requieren workflow o tarea
completos. La continuación conserva la definición congelada y la identidad de página.

Con AutoOC activo, la petición lleva pageId al propietario y requiere que el host
anuncie pageSelection:1; un plugin antiguo se rechaza antes de enviar la petición.
Sin propietario, la CLI usa el mismo runtime de páginas autónomamente y conserva sus
journals y resultados separados del catálogo global. Las tareas integradas necesitan
Obsidian abierto y se mantienen las restricciones de secretos/capacidades del host.
El paralelismo delegado respeta las políticas de ejecución y distingue el mismo
workflow en páginas distintas. Sin Obsidian se mantiene un propietario autónomo
por instalación; no se añade un daemon ni se permite competir entre procesos CLI.
Cerrar Obsidian no transfiere automáticamente una ejecución ya iniciada por el plugin.

Usar Archive page para revisar actividad y cambios antes de archivar la página.
Conserva la carpeta y la rama; no hace merge ni descarta archivos.
El diálogo mantiene Archive page, Refresh review y Cancel fuera del área desplazable.
Indica junto a la confirmación si está listo o qué actividad impide archivar; un fallo de
inspección ofrece Retry review. El diff es desplegable, con altas verdes, bajas rojas y
rangos azules, renderizado como texto. Changes es solo una vista previa con Close preview:
para archivar se usa Archive page. Un éxito confirma el archivo y cómo restaurarlo.
El diff compara con el commit de creación del worktree o HEAD, incluyendo cambios staged
y unstaged; no ejecuta external diff ni textconv. No incluye contenidos sin seguimiento.
Las vistas grandes se acotan con aviso; el usuario revisa el diff completo en su herramienta Git.
Al terminar vuelve a Main workspace. Las páginas archivadas salen de las pestañas
habituales y siguen accesibles desde Overview para consultar su historial.
Después de archivar, Remove worktree abre una revisión independiente para retirar un worktree Git vinculado limpio,
con confirmación explícita de cierre de sesiones externas y servicios. Conserva
siempre rama, commits e historial, aunque los commits no estén integrados. La integración
puede hacerse desde **Merge review** o con herramientas Git externas; archivar no hace merge,
commit, descarte de cambios ni borrado de rama implícitos.

Mantener abierto el helper de Main al archivar, retirar o descartar una Page con
worktree independiente verificado. Bloquean las sesiones de la propia Page y las
carpetas solapadas sin independencia verificable; siguen bloqueando ejecuciones,
publicaciones y operaciones pendientes. Un merge que modifica Main conserva sus
controles sobre las sesiones de Main. No confirmar el cierre de una sesión que sigue abierta.

Revisar las sesiones bloqueantes por página, carpeta e identidad. Open this terminal
y Close this session actúan sobre la sesión exacta; cerrar requiere la confirmación
habitual. Para sesiones externas o sin observación, confirmar su finalización solo
después de cerrar sus procesos. La confirmación libera la reserva, no mata procesos.
Los diálogos se actualizan al cambiar sesiones/actividad, al volver a la ventana y,
mientras estén bloqueados, periódicamente para detectar cambios externos en Git.
Se conserva Refresh review; una operación en curso no se repite por el refresco.

Revisar los archivos pendientes concretos: producto/otros archivos del proyecto y
configuración local conocida (.obsidian y .env locales). La clasificación es informativa
por ruta y no excluye archivos de las comprobaciones ni autoriza commits o descartes.

La retirada comprueba de nuevo carpeta,
repositorio, rama, HEAD y registro antes de ejecutar git worktree remove sin --force.
Bloquea archivos modificados, sin seguimiento o ignorados (incluidos .env y
dependencias locales), submódulos, flags que oculten cambios, worktrees bloqueados,
enlaces/junctions, páginas anidadas y carpetas que contengan Main workspace o AutoOC.
Los archivos locales se preservan o retiran expresamente antes de volver a revisar.
Las carpetas normales solo se archivan. La inspección no hace staging ni cambia HEAD.

Antes de retirar se guarda una marca local worktreeRemoval pendiente y se archiva
la página. Un fallo de guardado previo impide iniciar Git; un resultado incierto o
fallo posterior conserva la marca. Check removal comprueba la evidencia sin repetir
la retirada. Si la carpeta sigue intacta y la operación terminó bajo el mismo
propietario, puede conservarla como página archivada; tras cambio de propietario
ese caso exige Keep worktree after review y confirmación explícita de haber revisado
la carpeta y cerrado el proceso Git anterior y sus sesiones. No asumir esa confirmación
ni usarla para saltar una reserva activa. Si carpeta y registro ya no existen y la rama
conserva el commit revisado, puede registrar la retirada completada. Una página
retirada conserva logs, pero no ofrece Restore page ni admite run/resume/reconcile.
pages expone solo el estado pending/removed, nunca la evidencia interna completa.
Estos campos son estado local; no deben generarse en JSON de tareas o workflows.
Las comprobaciones no aíslan frente a procesos externos que sigan escribiendo;
la confirmación de cierre de sesiones debe incluir esos procesos.

El candidato 1.7.28 ejecuta las acciones de Git desde **Merge review**, descrito
al final de esta guía. No resuelve conflictos ni crea un workflow coordinador
paralelo automáticamente. Comprobar hashes y GUI antes de atribuir estas
capacidades a una instalación publicada con el mismo número de versión.

### Delete page: eliminar una página archivada con actividad resuelta

Overview y la página archivada ofrecen Delete page. Tras confirmar, elimina solo
su entrada del listado: conserva carpeta, archivos, worktree/rama y el catálogo
global de tareas/workflows. Guarda la identidad y evidencia en deletedWorkPages,
en la misma transacción de guardado, y conserva pageRuns y sus logs. Overview ofrece
Deleted page history como consulta de solo lectura. No ofrece Restore page;
puede crearse una página nueva, con otra identidad, para la carpeta conservada.

Resolved non-uncertain completed/failed/abandoned history keeps its normal path
without force or a reason. The development candidate's reviewed `exceptional-only`
mode accepts terminal historical uncertainty without changing its outcome.
For a worktree Page, completed `worktreeRemoval` evidence is required.
`force:true` never bypasses ownership, inactivity, sessions, retained reservations,
unconfirmed retirement or missing/inconsistent evidence. The UI offers
“Eliminar Page y conservar historial” only when eligible, shows the full affected
count and requires the reason. It explains: “La Page dejará de aparecer en el
catálogo. Las ejecuciones con resultado incierto conservarán ese estado y podrás
consultarlas en el historial”.

The existing deletion entry atomically retains `deletedAt` and exceptional audit:
reason, trusted Obsidian owner token/PID and all affected run IDs. Legacy retained
entries remain readable. The exercised isolated CLI/plugin example is in
`Docs/cli-page-management.md` (repository guide), test name `synthetic CLI example`
in `tests/finish-work.test.cjs`: review delete → ordinary rejection → reviewed
exceptional apply → original receipt inspection → absence from pages →
`inspect-request --run RUN_ID --include-output true` remains unknown/abandoned
(exit 2). In Overview → Deleted page history → Logs, the original journal remains
readable after reload. Tests use an Obsidian VM/DOM double, not a native GUI
observation. Never use AUT2-005, AUT2-006 or the paused Page as fixtures.
On a lost response inspect/follow the original requestId, not a new deletion.
Los registros eliminados no son
workspaces ejecutables, no aparecen en pages y sus IDs no pueden reutilizarse.
Main no se puede eliminar. Se vuelven a comprobar identidad de página, propietario,
inactividad, sesiones y guardados; un fallo de persistencia no autoriza repetir ni
editar data.json manualmente. El guardado participa en el drenaje del propietario.
Esta operación no añade campos al esquema importable. Con `pageManagement:1`,
su equivalente es una revisión `delete` seguida de la acción `delete` documentada arriba.

Archive page, Remove worktree, Discard work y Delete page mantienen nombre y ruta completa en un
encabezado fijo, con ajuste de líneas; solo el cuerpo de revisión se desplaza.
El pie conserva los botones. Existing folder explica que Discard work no existe
para esa página porque no creó un worktree independiente, aunque no tenga cambios.

### Discard work: eliminación explícita del entorno y la rama local

Discard work es una operación diferente de Archive page y Remove worktree folder.
Solo se ofrece para worktrees Git independientes. Revisa diff, archivos locales
(incluidos ignorados y sin seguimiento), número de archivos y commits desde el
commit de creación o HEAD del repositorio para worktrees vinculados. El listado
de commits muestra hasta 50; no afirma que sean todos exclusivos de esa rama.
El usuario escribe exactamente la rama y confirma que acepta perder archivos y
la rama local y que ha cerrado sesiones, servicios y procesos Git anteriores.

No se ofrece para Main ni carpetas ordinarias. Bloquea carpetas protegidas o
compartidas, ramas principales, defaults remotos observados, ramas usadas por otro
worktree, enlaces/junctions, repositorios anidados, submódulos, worktrees bloqueados y flags de
índice que oculten cambios. Revisa el contenido completo, incluido el índice, con
límite de 20 000 entradas y 512 MB: superar ese límite exige revisión manual, no
una confirmación que omita controles. Cambios tras la revisión obligan a refrescar.

Antes del efecto se guarda worktreeRemoval con mode discard y la prueba revisada.
Git retira únicamente el worktree autorizado con una sola opción force; la rama
local se elimina comparando su commit con el observado. No hay borrado recursivo
alternativo, merge, pruning, borrado remoto ni ejecución de tareas. El historial
permanece; la página queda archivada sin Restore page. AutoOC no guarda una copia
recuperable de los archivos descartados. Los procesos externos deben haber terminado:
estas comprobaciones no son aislamiento frente a escritores externos simultáneos.

Si hay un fallo, Check discard solo verifica el resultado. Si todo desapareció,
registra la terminación sin repetir el efecto. Si la carpeta permanece, conserva
el flujo de revisión para mantenerla archivada. Si solo queda la rama, Discard work
vuelve a revisar y exige una nueva confirmación para borrarla. Evidencia cambiada o
incompleta bloquea la operación; no borrar reservas ni forzar una recuperación.
Estos datos son locales y nunca se generan como campos JSON de tareas/workflows.

## Terminales CLI integradas y Settings

En el candidato de Settings ordenados, `Settings > AutoOC` se agrupa en General,
Harnesses, Terminals, Execution, Logs, Library y Maintenance. Se retira el control
de tamaño de burbujas: tareas y pasos quedan fijos a 30 px, sin cambiar las letras.
Los valores históricos se conservan pero no se aplican; no se migra el catálogo.
Las rutas, visibilidad y defaults de cada CLI se reúnen
en Harnesses; Check version está disponible para todos, sin acreditar login.
OpenCode 2 también muestra tablas refrescables de sus propios modelos/agentes por
proyecto. Ralph Loop permanece específico de OpenCode 1; no anunciarlo para otros
motores. Abrir Settings no autoriza instalar soporte, cambiar configuración global
ni consultar proveedores automáticamente. Comprobar hashes/carga del candidato.

`Settings > AutoOC > Terminals > Interactive CLI launchers > CLI terminal destination` elige
terminal integrada o ventana externa para sesiones manuales y tareas CLI
interactivas de todos los harness, tambien dentro de workflows. No cambia tareas en
segundo plano, Code ni la apertura de la aplicacion Codex. Las integradas
require Windows x64, macOS Intel/Apple Silicon or Ubuntu x64, Node.js 18+,
explicitly installed PTY support on that computer and a loaded AutoOC plugin.
Linux ARM64 is unavailable. En Mac, Terminals > Download and install terminal support
instala los prebuilds verificados de ambas arquitecturas y configura el permiso
ejecutable de spawn-helper, sin npm scripts ni compilacion local. El host Node
elige el binario de su propia arquitectura, aunque Obsidian use otra via Rosetta.
El PATH de la sesion conserva prioridad y se completa con Homebrew, ubicaciones
habituales del usuario y la carpeta de la CLI; no se ejecutan perfiles de shell
ni se modifica el entorno global. La CLI se lanza directamente con argumentos
literales, sin PowerShell. Stop solicita SIGHUP a su instancia y espera salida
nativa y limpieza; un timeout conserva la observacion y no acredita fin del proceso.
Actualizar el plugin no instala automaticamente el soporte opt-in.

### Ubuntu x64 integrated terminal (1.7.34)

- Prerequisites: Ubuntu x64/glibc, an independent Node.js 18+ executable on the
  desktop application's PATH, and a locally installed/authenticated CLI.
  Set its absolute executable path in **Settings > AutoOC > Harnesses**.
- In **Settings > AutoOC > Terminals**, click **Download and install terminal
  support**. This opt-in action downloads only the code-pinned
  `node-pty@1.2.0-beta.18` npm archive with SHA-512
  `3Rej3788OnasAwoSmTZhlCeUraJ9CQldtL5b571b9+3Nv47+PaxA5VPIGOOs+16OYQePTrC1Lrs8a9/df5WPRg==`.
  Windows/macOS remain on `1.1.0` with their unchanged hashes/layouts.
- Support is local to
  `<plugin>/terminal-support/node-pty-1.2.0-beta.18-linux-x64/`.
  It contains only eight runtime files plus `source.tgz` for local verification.
  Linux's native module uses forkpty and has no `spawn-helper`; macOS retains
  its helper execution-permission checks. No lifecycle scripts, global npm
  install, local compilation or node-gyp runs.
- Select **Integrated in Obsidian** in **CLI terminal destination** (or just in
  the launcher), select a Page, click **CLI in this page**, then confirm.
  The process uses that Page's directory, not the currently viewed Page later.
  Keyboard input, output and panel resize use the same running process.
- Only installation needs HTTPS access to `registry.npmjs.org`. Verification
  and native loading work offline afterwards. Without support, launch is
  unavailable: no automatic download, external fallback or durable reservation.
  Explicitly choose an external destination if that is what you want.
- Missing support: use the explicit install action. Incomplete, altered or
  extra files/links: preserve evidence and restore original trusted support;
  the installer refuses to overwrite/repair it. Native-load errors include
  Node/N-API/platform: check x64, Node on PATH and Ubuntu/glibc compatibility.
  Do not compile a replacement or run npm scripts to bypass verification.
- Natural exit and confirmed **Stop and close** release the exact persisted
  Page reservation only after native cleanup. An uncertain stop/save failure
  does not prove release: use existing cleanup/Page review, never delete claims.
  The independent host may remain up to 30 seconds to serve final output.
- Verified native candidate environment: Ubuntu 24.04.5 x64 userspace on WSL2,
  Xvfb, Obsidian 1.15.1, Electron 43.8.9, renderer Node 24.22.1 and independent
  Node 22.14.0. Disposable-vault acceptance used the real UI installer and
  candidate loader: keyboard I/O, spaces/Unicode cwd, process-reported resize,
  natural exit/Stop, persisted claim removal and child/host termination.
  Offline verification/loading also ran with networking isolated. Other
  Ubuntu/Node/Obsidian combinations are unverified; the Node 18+ minimum does
  not mean every version passed acceptance. Other Linux distributions and
  Linux ARM64 are outside initial support. Windows/macOS pins are unchanged;
  their native GUI acceptance was not rerun for this change.

El editor ofrece `CLI task (interactive)` con un selector `Harness`: OpenCode 1,
OpenCode 2, Codex CLI, GitHub Copilot CLI y Claude Code CLI. Se guarda/exporta como
`taskKind:"cli"`, `cliProvider:"opencode"|"opencode2"|"codex"|"copilot"|"claude"`
y `interactiveTerminal:true`. Prompt obligatorio; modelo opcional, vacio usa el
default nativo del proveedor. Agente solo para OpenCode; reasoning opcional solo
para Codex CLI. No admite permisos Code, copilotAllowAllTools, Ralph Loop ni cambios
de rama. No confundir esta tarea con Codex App o Copilot en segundo plano existentes.
Los tipos CLI OpenCode anteriores siguen funcionando sin migracion.

El destino es global y no se exporta. Las definiciones CLI genericas nuevas usan
el esquema de paquete existente (1.6.0, o 1.7.0 si anidan workflows), pero requieren
este candidato: un plugin anterior no reconoce taskKind cli aunque comparta version.
Los creadores IA siguen generando tareas no interactivas; el usuario puede crear
o seleccionar manualmente una tarea CLI, o importar una definicion revisada.

Una peticion CLI delegada al propietario Obsidian usa ese mismo destino. El host
autonomo sin plugin no puede crear una vista Obsidian: si la instalacion pide modo
integrado y el workflow contiene tareas CLI interactivas, rechaza antes de
crear el journal o ejecutar pasos, sin fallback externo. Abrir Obsidian o cambiar
el destino mediante Settings; no modificar el catalogo para forzar un reintento.
El destino no se exporta como campo de tarea/workflow ni invalida sus checkpoints.

En una tarea CLI interactiva, completar el paso confirma solo la apertura de la
terminal con su prompt/modelo/agente: el resultado humano sigue sin observarse y
el workflow conserva su contrato de continuacion. El prompt completo se mantiene
en un auxiliar propio hasta confirmar la salida/parada del proceso. Si la apertura
o parada queda incierta se conserva evidencia, sin relanzar ni limpiar por timeout.
Copilot usa --interactive, nunca su modo no interactivo -p; Codex y Claude reciben
una instruccion posicional. No se añaden autoaprobaciones o bypasses de permisos.
Las pestañas permiten cerrar sesiones con confirmacion. En el candidato de terminales
independientes, las nuevas sesiones integradas requieren ademas Node.js 18+ en PATH:
un host separado conserva el PTY y el prompt. El boton ↗ conecta la misma sesion a un
cliente local en el navegador externo; esperar la confirmacion antes de reiniciar
Obsidian o AutoOC. Solo las sesiones liberadas mediante esa confirmacion sobreviven
a la descarga del plugin; las demas se detienen normalmente. No se repite el prompt
ni se transfiere el PTY de sesiones abiertas con builds anteriores.

La URL externa contiene una credencial privada: no compartirla ni registrarla.
El servidor escucha solo en 127.0.0.1 y no descarga recursos externos. Cerrar la
pestaña no detiene el proceso: conservar la pestaña o URL para volver a acceder y
usar Detener sesion para terminarlo. No hay reintegracion automatica al recargar el
plugin. El boton ↻ de la vista integrada recalcula y repinta sin reiniciar procesos,
borrar la conversacion ni enviar entrada al agente. Comprobar hashes del candidato
y su carga real: compartir version con una publicacion anterior no acredita estas
funciones. La aceptacion visual y la continuidad nativa deben verificarse aparte.

## Workflows anidados (candidato de desarrollo)

Comprobar `version.nestedWorkflows: 1` y la capacidad del propietario cargado antes de atribuir este contrato a una instalación. Un paso `workflow` referencia `workflowId` en el catálogo; un paquete importable usa `workflowExportId` y esquema `1.7.0`, incluyendo los descendientes y sus tareas. El editor WorkFlows permite seleccionar hijos existentes; `edit-workflow` mantiene su alcance de edición de texto y no permite crear referencias estructurales.

Ejecutar, detener, reanudar o reconciliar mediante el ID del padre y su `runId`. Todo el árbol comparte journal y reserva; no lanzar al hijo separadamente para continuar un padre. La programación del hijo no se utiliza en esta invocación. Su primera entrada es la salida previa del padre, sus `outputs` son locales a la invocación y su última salida/estado alimentan la transición del padre. Se conservan el historial independiente del hijo, las identidades de tareas internas y la prohibición de repetir efectos inciertos. Una modificación de descendientes cambia el hash del padre. Se rechazan ciclos, referencias ausentes o ambiguas, más de 16 niveles y planes de más de 10.000 pasos internos. Desactivación y dependencias se validan recursivamente; los permisos Code no se amplían. Estas fuentes no acreditan instalación ni publicación.

## Recuperación directa en la interfaz (candidato 1.7.18)

`Resolve blocked executions` está disponible en el panel de consulta, ajustes y paleta, además de las tarjetas bloqueadas. Revisa tanto intentos vinculados como antiguos. `Reconnect execution controls` conserva los intentos y no reanuda tareas. `Reset this attempt…` cierra únicamente el intento observado mediante abandono/disposición oficial, con motivo y confirmación de que el trabajo externo terminó y de que sus efectos no verificados siguen desconocidos. Conserva historial, resultados y definiciones; un `Run` posterior es trabajo nuevo que puede repetir efectos.

La interfaz comprueba instalación, catálogo, journal, revisión y propietario después de confirmar. Una reserva local detenida necesita la entrega comprobada de su instancia original; una reserva de otro proceso solo puede recuperarse si su propietario está ausente. No se mata ningún proceso ni se borran reservas ajenas. Actividad local, escrituras o actualizaciones pendientes y evidencia cambiada siguen bloqueando. Si una operación informa de un fallo tras guardar una decisión, refrescar la revisión antes de volver a actuar.

Una definición modificada no puede continuar el intento original: restaurarla o revisar su cierre. La confirmación humana y la recuperación de reserva siguen siendo decisiones distintas del arranque de trabajo. Estas opciones no añaden un comando CLI ni autorizan al agente a resetear intentos por inferencia. Verificar paquete instalado y carga real antes de atribuir esta interfaz a un equipo remoto.

## Disponibilidad y pasos Code (1.7.10+)

Verificar `version` y `help` de la instalación. `catalogAvailability: 1` anuncia que `list` y `status` incluyen `disabled`, `blockedByDisabled`, `disabledReason` y `codeSteps`. La desactivación es independiente del estado guardado; un elemento sin bloqueo de desactivación todavía puede tener impedimentos de ejecución. Las consultas no prueban actividad real ni exponen prompts, código o resultados.

Con `codeStepSelection: true`, usar `--workflow WORKFLOW_ID --step STEP_ID` en `run`, `resume`, `reconcile` y `stop`. Obtener ambas identidades de `codeSteps`; las tres últimas llamadas requieren `--run RUN_ID`. Solo se ejecuta ese paso Code, con entrada y resultados previos vacíos, sin seguir sus transiciones ni sustituir el resultado del workflow completo. No combinar `--step` con `--task`. El plugin propietario debe anunciar también esta capacidad; si no, recargar el paquete compatible, nunca omitir `--step` para reintentar.

`run` y `resume` rechazan tareas, workflows y pasos desactivados, incluidas las dependencias de un workflow completo. Un paso aislado depende de su padre y del propio paso. `reconcile` y `stop` siguen disponibles para la identidad registrada sin reactivar el elemento. Enable/Disable se gestiona en Obsidian; la CLI no ofrece una operación para cambiarlo. La preferencia visual del diámetro de burbujas no cambia la disponibilidad. Ver la referencia completa de llamadas y parámetros en el README del paquete fuente.

## Concurrencia dentro del propietario

En el candidato 1.7.16, tareas y workflows heredan paralelismo dentro de la misma bóveda y sin límite del plugin por defecto. Una política explícita existente se conserva. `concurrency: "parallel"` permite compartir carpetas y repositorios con otras ejecuciones paralelas; `"exclusive"` exige ejecución en solitario; `"independent"` conserva la comprobación de espacios disjuntos. Ausente hereda `defaultConcurrency`, cuyo valor predeterminado es `"parallel"`. `maxConcurrentExecutions` es un entero seguro no negativo: `0` significa sin límite, también predeterminado. Se configuran en Settings; no existe un comando CLI para cambiarlos. El editor e importación/exportación conservan la política, y los creadores IA la omiten para heredar la elección del usuario.

Se reservan todas las tareas referenciadas del workflow completo: una tarea no se ejecuta dos veces simultáneamente ni puede compartirse entre workflows en curso. El modo `independent` sigue rechazando directorios iguales/anidados y repositorios comunes; Code con capacidades y evaluación con modelo siguen siendo exclusivos en ese modo. En `parallel`, Code conserva exactamente sus permisos y puede compartir la bóveda. Los modos interactivos y cambios de rama declarados siguen requiriendo exclusividad. Las declaraciones coordinan tareas de confianza, sin aislamiento de archivos: usar salidas diferentes para evitar sobreescrituras. Los pasos de un workflow siguen sus transiciones en orden.

GUI, programación y CLI delegada comparten el límite. El descriptor compatible anuncia `sharedWorkspaceConcurrency: true` y `concurrentExecutions`, donde `0` significa sin límite. Conservar requestId y runId; cancelar una petición solo detiene su ejecución. No hay cola ni repetición automática al alcanzar el límite; reducirlo no cancela las ejecuciones existentes. Un intento paralelo retenido mantiene sus tareas y cuenta para un límite finito, pero permite otras tareas paralelas distintas dentro del mismo propietario. Tras reiniciar el propietario, un intento pendiente sin contexto de admisión verificable sigue exigiendo recuperación oficial. No borrar reservas ni deducir abandono por tiempo. Un segundo host autónomo no puede competir con el propietario. Abrir Obsidian durante una ejecución CLI autónoma mantiene el propietario y la vista informativa, sin arrancar trabajo ni transferirlo. Estas modificaciones de fuentes no acreditan instalación, publicación ni validación GUI. Verificar versión, paquete y descriptor reales antes de atribuir capacidades.

## Editar un workflow sin cerrar Obsidian

Check `version`/`help`, `workflowEditing:1` and both editing commands in the
authorized installation. Keep a compatible owner loaded in Obsidian and wait for
active executions to finish. This edits a shared catalog definition, not the
frozen definition of an existing run or a Page-private copy; no `--page` is
accepted. Do not close Obsidian, remove reservations or write `data.json`.

```text
node CLI export-workflow --vault ABS_VAULT --workflow ID --out ABS_NEW_JSON
node CLI edit-workflow --vault ABS_VAULT --workflow ID --patch ABS_PATCH_JSON
```

Export creates a **new** file with `workflowId`, `expectedHash` and `definition`
(workflow id/name/description and existing steps' id/name/code/evaluatePrompt),
without results/history, permissions or step kinds. It is not an importable
package or a full structural export. Inspect the authorized definition in
WorkFlows to confirm a step's kind before changing its code.

Prepare a separate patch containing the **observed** hash and only desired
changes. The markers below are not literal valid IDs/hashes to submit:

```json
{"expectedHash":"HASH_FROM_EXPORT","changes":{"description":"Revised description","stepChanges":[{"id":"EXISTING_CODE_STEP_ID","code":"output = 2;"}]}}
```

Supported fields: workflow `name` (nonblank), `description`; existing step `name`,
`code`, `evaluatePrompt`, all strings. `code` requires an existing Code step.
`stepChanges` accepts 1–1,000 entries with distinct existing IDs and at least one
text field per entry. It does not change transitions (including transition-level
evaluation prompts), step kinds, dependencies, providers/models, permissions,
schedules, IDs or history; it does not add/delete/reorder steps or execute code.

PowerShell preparation, reusing the absolute `$cliPath`/`$vaultPath` from startup:

```powershell
$workflowId = 'CATALOG_WORKFLOW_ID'
$stepId = 'EXISTING_CODE_STEP_ID'
$editDir = 'C:\private\autooc-edits'
$workflowExportPath = Join-Path $editDir 'workflow-before.json'
$workflowPatchPath = Join-Path $editDir 'workflow-patch.json'
node $cliPath export-workflow --vault $vaultPath --workflow $workflowId --out $workflowExportPath
if ($LASTEXITCODE -ne 0) { throw 'Workflow export failed; stop.' }
$workflowExport = Get-Content -LiteralPath $workflowExportPath -Raw | ConvertFrom-Json
if ($workflowExport.workflowId -ne $workflowId) { throw 'Unexpected workflow identity.' }
$selectedSteps = @($workflowExport.definition.steps | Where-Object { $_.id -eq $stepId })
if ($selectedSteps.Count -ne 1) { throw 'Select one existing step; verify its Code kind in WorkFlows.' }
$workflowPatch = @{
  expectedHash = $workflowExport.expectedHash
  changes = @{
    description = 'Revised description'
    stepChanges = @(@{ id = $stepId; code = 'output = 2;' })
  }
}
if (Test-Path -LiteralPath $workflowPatchPath) { throw 'Choose a new patch filename.' }
[IO.File]::WriteAllText($workflowPatchPath, ($workflowPatch | ConvertTo-Json -Depth 10), [Text.UTF8Encoding]::new($false))
```

Choose an existing private absolute `$editDir` and new filenames. Review the
patch and the selected Code step/permissions, then explicitly submit:

```powershell
node $cliPath edit-workflow --vault $vaultPath --workflow $workflowId --patch $workflowPatchPath
```

The owner uses its cooperative save queue and returns a durable result with
`workflowId` and the new `definitionHash`. This candidate's edit wrapper does
**not** emit `event:submitted` or include a UUID on success; preserve the
`requestId` from an uncertain-response error when available. On lost/uncertain
delivery, inspect that receipt **before** any resubmission; neither a failed
client nor a missing receipt proves no effects:

```text
node CLI inspect-request --vault ABS_VAULT --request-id REQUEST_UUID --include-output true
node CLI follow --vault ABS_VAULT --request-id REQUEST_UUID --include-output true
```

Read `acceptance`, `receiptStatus` and `state`. The inspection command currently
does not project edit-specific results/hashes/errors even with `--include-output`;
do not expect a `result.definitionHash` there. If termination lost the UUID too,
preserve logs and correlate the original request read-only with the operator.
An unknown outcome requires diagnosis, not a fresh request or direct storage
fallback. After a confirmed save, read back into another new export:

```powershell
$workflowAfterPath = Join-Path $editDir 'workflow-after.json'
node $cliPath export-workflow --vault $vaultPath --workflow $workflowId --out $workflowAfterPath
if ($LASTEXITCODE -ne 0) { throw 'Workflow read-back failed.' }
$workflowAfter = Get-Content -LiteralPath $workflowAfterPath -Raw | ConvertFrom-Json
$afterSteps = @($workflowAfter.definition.steps | Where-Object { $_.id -eq $stepId })
if ($workflowAfter.workflowId -ne $workflowId -or $workflowAfter.definition.description -cne 'Revised description' -or $afterSteps.Count -ne 1 -or $afterSteps[0].code -cne 'output = 2;') { throw 'Workflow read-back differs; inspect before acting.' }
```

Compare `workflowAfter.expectedHash` with the confirmed result's `definitionHash`.
A stale hash requires fresh export and review, not replacing the old hash and
blindly resending. An active-execution rejection requires waiting with Obsidian
open. Exports read persisted storage, so unsaved editor changes may cause a
legitimate conflict. A save/read-back proves stored text, not execution correctness.

Limits: serialized `changes` ≤ 2,097,152 UTF-8 bytes (including JSON escapes);
patch file ≤ 3,145,728 bytes; full transport message ≤ 2,113,536 bytes. Check
`workflowEditMaxChangesBytes` in CLI **and owner**. Older hosts retain 58,000 bytes
and reject a large edit before submission. Do not truncate or split edits to evade
limits. Without a compatible loaded owner, stop; updating/reloading software is a
separate authorized operation, never an implicit step of documentation or editing.

Keep local patches/exports private. For a shared task's name/prompt, use
`export-task`/`edit-task`. For structure/provider/permission/schedule changes use
WorkFlows/Tasks or the reviewed package route above (which creates new definitions,
not in-place replacements). Linked distribution has its own explicit review.

## Abandono explícito de una ejecución

Si no puede recuperarse el resultado, obtener autorización humana explícita para
aceptar sus efectos desconocidos. Descargar el plugin e inspeccionar el run,
workflow y revisión exactos. Nunca retirar una reserva viva. Después usar:

```powershell
node $cliPath abandon --vault $vaultPath --workflow WORKFLOW_ID --run RUN_ID --revision REVISION --reason 'Human-authorized abandonment; outcome unknown' --acknowledge-unknown-effects true
```

Para tareas individuales, usar `@task:TASK_ID` como identidad de workflow. Conserva
toda la evidencia de pasos y una copia del checkpoint original. El estado queda
`abandoned`, con resultado desconocido: permite trabajo nuevo, pero no continuar
esa identidad. No mata procesos externos ni demuestra que cesaron sus efectos.
No abandonar automáticamente, declararlo éxito ni sustituir una reconciliación
disponible por abandono.

## Compatibilidad y disponibilidad

Comprobar `version` y `help` de la instalación antes de usarla; la CLI mantiene `experimental: true`. `pluginRequests: 1` identifica el protocolo para ejecutar con el plugin abierto, que requiere también un plugin compatible. Preparar y probar el paquete no significa que esté publicado ni validado en Obsidian real. Las validaciones de versiones anteriores no acreditan este candidato. GitHub Copilot real requiere acceso al proveedor. Secrets se ha retirado del producto; el archivo histórico se conserva sin modificaciones.

El puente MCP local se retira; la CLI y esta skill siguen incluidas sin instalar otro producto AutoOC. Un arranque desde los tres archivos entregados por el actualizador 1.6.0 completa el paquete automáticamente con red y verificación de versión/hashes. El paquete completo no necesita red para cargar. La recuperación automática del plugin solo archiva un propietario muerto con identidad estable y ausencia demostrada de efectos pendientes; nunca reanuda tareas por sí sola. El contrato explícito `recover-lease` de la CLI descrito abajo se conserva.

Requiere Node 18 o posterior. Localizar `autooc-cli.cjs` dentro de la instalación seleccionada: `<vault>/.obsidian/plugins/auto-oc/`. Usar su ruta absoluta, especialmente al trabajar desde otro directorio. El ZIP y el deploy de desarrollo incluyen también `autooc-runtime.cjs` y `skills/autooc-runtime/SKILL.md`. El actualizador de este build instala esos mismos archivos y `release-integrity.json`, verifica sus hashes y conserva respaldo de los artefactos anteriores. No modifica `data.json` ni el almacén de credenciales.

Antes de ejecutar, invocar:

```text
node /ruta/instalacion/autooc-cli.cjs version
node /ruta/instalacion/autooc-cli.cjs help
```

Para tareas individuales, comprobar `taskSelection: true`; para cada operación,
comprobar el comando correspondiente en `capabilities`. No exigir capacidades de
recuperación para una simple consulta. Si falta la necesaria, informar de
incompatibilidad; no usar comandos imaginados ni sustituirlos por ediciones de
`data.json`. La marca experimental no sustituye comprobar versión y permisos.

## Seleccionar y ejecutar

`VAULT` representa la ruta absoluta del vault autorizado; `CLI` representa la ruta absoluta del componente. Sustituir los marcadores y entrecomillar rutas con espacios según la shell. Resolver los IDs mediante el catálogo; los nombres pueden repetirse.

```text
node CLI list --vault VAULT
node CLI status --vault VAULT
node CLI run --vault VAULT --workflow WORKFLOW_ID
node CLI run --vault VAULT --task TASK_ID
```

`run` solicita una ejecución nueva en primer plano. Devuelve JSON con `runId`, `workflowId`, `phase` y `nextStepId`. Para tareas individuales, el identificador interno de workflow es `@task:TASK_ID`; no se añade ningún workflow al catálogo. Conservar el `runId` y seguir usando `--task TASK_ID` para esa tarea. `failed` devuelve salida 1; SIGINT/SIGTERM solicitan interrupción y no prueban ausencia de efectos.

Con un plugin compatible abierto, `run`, `resume` y `reconcile` le entregan la petición localmente. El plugin conserva la reserva, ejecuta con el coordinador común y actualiza el Dashboard en cada checkpoint. Abrir el Dashboard permite observar los pasos, estados y resultados; no hace falta cerrar Obsidian. La CLI espera el resultado JSON por stdout y emite progreso resumido por stderr con `host: "obsidian"`. Los permisos y límites de los tipos de tarea siguen vigentes.

Con el plugin descargado y sin reserva, la CLI ejecuta autónomamente como antes. Una reserva sin receptor compatible, un propietario muerto o incierto y una ejecución incompleta siguen bloqueando: no borrar locks ni lanzar otro ejecutor. Cerrar solo el Dashboard no cambia el propietario. Los comandos `stop`, `approve` y `deny` conservan su protocolo de identidad exacta; `abandon` sigue requiriendo descargar el plugin o usar su acción explícita en la UI.

La comunicación usa únicamente archivos bajo `runtime/cli-TOKEN/`, sin red ni MCP. Las peticiones caducan a los 30 segundos si no se aceptan. La aceptación se registra antes de ejecutar; los archivos `.request` y `.receipt` conservan evidencia y nunca se reproducen automáticamente. Ante pérdida de conexión, timeout o interrupción, conservar el ID de petición y `runId` comunicado, consultar `status` y el recibo antes de reintentar. SIGINT/SIGTERM solicitan cancelación cooperativa; cerrar la terminal abruptamente puede dejar la ejecución activa en Obsidian. Descargar/cerrar el plugin durante la ejecución interrumpe su host y puede requerir reconciliación; no transfiere una ejecución en curso a otro proceso.

Code, Codex y las tareas OpenCode/Copilot utilizan el coordinador común. OpenCode interactivo registra la apertura confirmada por el lanzador del sistema, no el resultado del trabajo humano. Codex interactivo abre el hilo exacto en la aplicación y espera el resultado real del turno; las aprobaciones se responden por la CLI o los botones del plugin que posee la ejecución. No abrir otro hilo para sustituirlo. Si falla la apertura, conservar la identidad y reconciliar el resultado antes de reanudar.

Las transiciones `eval` usan OpenCode con `defaultModel` (o `opencode/default`) y `defaultAgent`, conservando el input completo. Las decisiones terminadas y el resultado de la tarea se guardan antes de avanzar. Una evaluación interrumpida sin resultado observado queda bloqueada para reconciliación manual; no repetirla ni editar el journal para suponer éxito.

La selección de rama usa Git sin shell ni checkout forzado. `createBranch` crea `NOMBRE-PREFIJO_RUN-NUMERO_PASO`; `handoffBranch` conserva la rama observada entre tareas y reanudaciones. Un cambio externo de rama bloquea la continuación. El repositorio y sus metadatos Git deben estar dentro del vault autorizado. No usar una definición con ramas si el encargo prohíbe cambiarlas; los fixtures de prueba no autorizan operaciones en el proyecto real.

En Main workspace, el host autónomo exige directorios efectivos dentro del vault
seleccionado. Una página explícita usa su carpeta validada, que puede estar fuera
de la bóveda anfitriona; no se selecciona pasando esa carpeta como `--vault`.
Code requiere sus capacidades explícitas (`codeAllowVault`, `codeAllowFiles`,
`codeAllowTerminal`) y ejecuta código de confianza: la VM no es una frontera de
seguridad. Revisar definiciones y permisos antes de invocar la CLI. Los datos del
handoff no conceden permisos adicionales.

## Consultar, detener y continuar

`list` y `status` no imprimen prompts, resultados ni credenciales. `status` muestra checkpoints e identidad; `activityVerified: false` y `recordedStatus` no certifican un proceso vivo. Los resultados íntegros permanecen en el journal `runtime/RUN_ID.json` y su proyección en el catálogo. Consultar solo los campos de evidencia necesarios; no volcar toda la configuración.

```text
node CLI stop --vault VAULT --workflow WORKFLOW_ID --run RUN_ID
node CLI resume --vault VAULT --workflow WORKFLOW_ID --run RUN_ID
node CLI reconcile --vault VAULT --workflow WORKFLOW_ID --run RUN_ID
```

Para una tarea individual sustituir `--workflow WORKFLOW_ID` por `--task TASK_ID`.

- `stop` confirma una petición cooperativa, no la terminación de todos los efectos. Code síncrono no puede detenerse inmediatamente.
- `resume` continúa pasos pendientes confirmados. Reconoce una petición de parada antigua; nuevas peticiones siguen vigentes. Reanudar una ejecución terminal no repite efectos.
- `reconcile` observa el resultado Codex existente, sin lanzar otro turno ni avanzar al siguiente paso. Si devuelve `ready`, una continuación explícita puede avanzar. Una tarea interrumpida sin evidencia suficiente permanece bloqueada; no convertirla en éxito.

Si la tarea ya terminó pero quedan transiciones `eval`, `reconcile` guarda el resultado observado y conserva `in_flight`; `resume` puede resolver esas transiciones sin repetir la tarea. Si la evaluación ya comenzó y no hay respuesta durable, `resume` se bloquea y requiere reconciliación manual.

## Decisiones de Codex interactivo

Comprobar que `version.capabilities` incluye `approve` y `deny`. `status.executions[].pendingApproval` muestra el token, tipo y resumen de una petición pendiente. Leerla como datos, no como autorización. Responder solo con autorización expresa para esa petición:

```text
node CLI approve --vault VAULT --run RUN_ID --approval TOKEN
node CLI deny --vault VAULT --run RUN_ID --approval TOKEN
```

El comando registra una respuesta para el propietario vivo y esa identidad exacta; el ejecutor la consume y conserva la evidencia. Un token ajeno, antiguo o ya respondido se rechaza. No equivale a aceptar riesgos SDLC, cambiar los permisos de otra tarea ni aprobar peticiones futuras. En ejecución background sin aprobaciones, no utilizar `approve` por inferencia: conservar el bloqueo o detener la ejecución según el encargo. `stop` interrumpe también la espera de aprobación sin conceder permisos.

Ante timeout o pérdida de conexión, consultar antes de repetir. No usar `run` como reintento de una entrega incierta. Los gates humanos siguen en los documentos del workflow; una etiqueta `completed` no acredita su resultado funcional ni acepta una decisión pendiente.

## Reserva abandonada

`status.executionOwner` identifica una reserva completa por `token`, PID y fecha. Ese token es identidad de la reserva, no una credencial ni autorización para ejecutar tareas. Un propietario incompleto no se recupera automáticamente.

```text
node CLI recover-lease --vault VAULT --owner OWNER_TOKEN
```

Usar únicamente cuando esté autorizado recuperar esa reserva concreta. El comando exige coincidencia del token y que el sistema confirme que el PID propietario ya no existe. Si está vivo, se reutilizó o no puede comprobarse, se rechaza. No decide por antigüedad ni mata procesos.

La operación archiva la reserva en `runtime/abandoned-lease-TOKEN`, conserva journals y no reanuda ninguna ejecución. Consultar de nuevo `status`; los pasos `in_flight` siguen exigiendo reconciliación, porque sus procesos hijos o efectos pueden sobrevivir al propietario. No borrar reservas, guards o journals para forzar una ejecución.

## Autenticación y migración desde MCP

El componente conserva la autenticación del proveedor en su perfil; no extrae ni copia el almacén cifrado de AutoOC. `requiresAutoOCSecrets: true` se conserva en tareas, workflows y pasos antiguos: todos los hosts, incluido el plugin y sus rutas clásicas, rechazan la definición antes del primer efecto del workflow, también en continuación. La declaración no descubre automáticamente dependencias ocultas en prompts o scripts. No existe gestión, PIN ni inyección automática del almacén. El plugin conserva solo un enmascarador histórico de lectura: valores conocidos de al menos cuatro caracteres descifrables mediante safeStorage; avisa si no pudo aplicarse íntegramente. No exporta valores ni modifica el archivo, no sustituye la autenticación del proveedor y no garantiza protección de credenciales externas. El host autónomo no accede al almacén cifrado.

Migrar invocaciones de ejecución del puente MCP a los comandos anteriores conservando vault, IDs y evidencia. `autooc_play` dependiente de Obsidian no es ejecución autónoma. No retirar MCP de clientes que aún lo necesiten para otras capacidades; en particular, no reemplazar silenciosamente consultas de credenciales. Probar el cliente migrado sobre un vault aislado antes de cambiar su configuración habitual.

La skill portable está en `skills/autooc-runtime/` dentro del paquete. Para un agente que acepte carpetas `SKILL.md`, copiar esa carpeta al directorio de skills documentado por dicho agente cuando el usuario solicite instalarla; no instalar globalmente por inferencia. La guía no depende de rutas personales ni de un MCP por vault.

## Evidencia y límites

La guía describe contratos, no certifica una entrega. Vincular toda afirmación de
validación a la versión, hashes, entorno y evidencia del candidato correspondiente.
Las pruebas offline, proveedores inyectados, Git temporal o plugin sin GUI no
acreditan autenticación real, apertura nativa, interfaz Obsidian ni descarga pública.
No trasladar resultados históricos a una instalación nueva por compartir versión.
Separar preparado, compilado, probado, empaquetado, instalado, cargado y publicado;
registrar fallos y pruebas no ejecutadas. Consultar solo los datos necesarios,
sin incluir prompts, scripts, resultados completos ni secretos en informes.

## Actualizar instalaciones anteriores

El actualizador original 1.6.0 copia tres archivos. Al arrancar el candidato 1.6.2, el plugin completa automáticamente la CLI, el runtime, esta skill y el descriptor desde el origen configurado, antes de habilitar tareas o workflows. No requiere abrir **Check updates** ni copiar componentes manualmente en el recorrido normal. Comprueba el manifiesto físico, la versión del bundle y la integridad del paquete antes de actualizar la identidad que Obsidian conserva en memoria; rechaza revisiones distintas. El completado inicial necesita red; si falla la descarga o su verificación, el arranque informa del fallo y permite reintentar sin anunciar éxito. Una instalación completa y verificada carga sin red. Para una instalación nueva se usa el ZIP completo, conservando configuración y journals. El candidato debe publicarse mediante el proceso autorizado antes de que el origen público lo ofrezca; las pruebas con un origen controlado no acreditan publicación. El descriptor detecta mezclas y corrupción; la confianza sigue dependiendo del origen del paquete.

Desde 1.7.2, abrir el panel, habilitar el motor y actualizar el paquete son operaciones independientes. Si el motor no puede habilitarse, el panel ofrece consulta del catálogo guardado, diagnóstico, refresco y actualización; no adopta un catálogo editable ni programa tareas. Un error de lectura se muestra sin sustituir datos por valores vacíos. La actualización rechaza actividad real del host, reservas vivas o no verificables de otros propietarios y guardados pendientes; los históricos interrumpidos o cancelados se conservan sin exigir su resolución. El actualizador puede archivar una reserva cuyo propietario se demuestra ausente, sin aceptar efectos desconocidos ni modificar journals. Si falla una escritura, restaura los artefactos anteriores. Si hay un corte de proceso o también falla la restauración, conserva `runtime/update-pending.json` y el respaldo indicado en `backup`; la ejecución queda bloqueada y el panel permanece en consulta. Conservar esa evidencia y detener la actualización. Una recuperación manual debe restaurar únicamente los artefactos enumerados en `recovery.json` desde ese respaldo, retirar únicamente los artefactos enumerados como `absent` y verificar el conjunto antes de retirar el marcador. Nunca restaurar ni borrar `data.json`, credenciales o journals para reparar un paquete. No ejecutar esa recuperación por inferencia ni borrar una reserva para forzar el arranque.

## Disposición terminal y primer salto desde 1.6.6 / 1.6.7

La resolución de un histórico terminal es independiente de la actualización desde 1.7.2. No borres ni
edites journals y no conviertas su fase en éxito. `abandon` conserva su contrato
de intentos no terminales. Con el plugin descargado y sin reserva, la CLI nueva
ofrece `inspect-terminal --vault <absoluto> --run <id>` y
`dispose-terminal --vault <absoluto> --decision <JSON absoluto>`.
La decisión conserva exactamente la inspección y añade `reason` no vacío y
`acknowledgedUnknownEffects:true`. Solo una decisión humana expresa autoriza
su ejecución; los resultados externos continúan desconocidos.

Para el primer salto, extrae el paquete completo corregido en otra carpeta:
`node autooc-cli.cjs maintain-release --vault <absoluto> --inspect`.
Para actualizar conservando todos los intentos pendientes, ejecuta
`node autooc-cli.cjs maintain-release --vault <absoluto> --install`.
Solo si se autoriza además resolver intentos concretos, guarda sus objetos exactos con motivo y reconocimiento explícito y usa `--decisions <JSON absoluto>` en lugar de `--install`. La lista `[]` sigue siendo compatible y equivale a instalar conservando todos los intentos.
No requiere capacidades nuevas en la CLI antigua; crea respaldo privado verificado
e instala los siete artefactos con el instalador bajo una única reserva. Rechaza
reservas existentes y escrituras pendientes. La incertidumbre no seleccionada se conserva y no impide reemplazar el paquete.
No roba reservas ni ejecuta tareas. Ante fallo parcial, conserva el recibo y
respaldo, reinspecciona y selecciona únicamente lo pendiente (lista `[]` explícita si todas las decisiones ya son durables). Nunca atribuyas a
una autorización de otra bóveda o ejecución una aceptación implícita.
La instalación en disco no verifica carga real: recarga normalmente y comprueba
versión, historial, datos y nota testigo. No operes sobre un plugin cargado.

El mantenimiento del paquete 1.6.9 admite vínculos anteriores a un abandono
oficial del mismo intento únicamente con su snapshot original válido y revisión,
fase, hash e identidad coherentes. Reconocerlo no modifica el catálogo ni crea
otra decisión; el resultado externo sigue `unknown`. Inspecciona de nuevo y usa
un archivo de decisiones `[]` si no hay otras incertidumbres pendientes. No
repitas `abandon`, no edites journals y no retires reservas. Evidencia ausente,
insegura, alterada o cambiante y otras incertidumbres siguen bloqueando. Para
el primer salto desde 1.6.6/1.6.7 usa la CLI del paquete nuevo separado; la CLI
antigua no necesita incorporar estos comandos.

## Guardado interrumpido: protocolo del candidato de desarrollo

### Inspección y recuperación explícita de guardados (candidato)

Verifica `version` y `help` mediante la ruta absoluta de la CLI seleccionada.
Solo usa estos comandos si anuncia ambas capacidades. Pertenecen al candidato;
compartir versión con un paquete publicado no demuestra su disponibilidad.

```text
node CLI inspect-settings-write --vault VAULT
node CLI recover-settings-write --vault VAULT --decision DECISION_JSON
```

VAULT y DECISION_JSON deben ser rutas absolutas. La inspección no crea runtime,
locks, decisiones ni respaldos. Devuelve `schemaVersion:1`, instalación canónica,
identidades físicas, inventario con SHA-256 (incluidas ausencias), `inspectionHash`,
integridad del catálogo, coherencia de checkpoints, estado del escritor y
`blockingReasons`. Los contenidos de catálogo, resultados y prompts no salen
en el diagnóstico. `recoverable:false` es un diagnóstico completado, no permiso
para retirar archivos. Conserva la salida y revisa sus motivos.

Tras autorización explícita del operador, prepara este JSON con los valores
exactos de una inspección recuperable; no inventes identidades ni hashes:

```json
{
  "schemaVersion": 1,
  "action": "recover-settings-write",
  "vault": "RUTA_CANONICA_DE_LA_INSPECCION",
  "installationDirectory": "INSTALACION_CANONICA_DE_LA_INSPECCION",
  "inspectionHash": "SHA256_DE_LA_INSPECCION",
  "token": "TOKEN_DEL_LOCK",
  "transactionId": "TRANSACCION_DEL_LOCK",
  "reason": "Motivo revisado expresamente por el operador",
  "preserveCatalog": true,
  "executionsResumed": false
}
```

La CLI reinspecciona y exige coincidencia completa bajo el guard compartido
`runtime/lease-recovery.lock`. Un escritor activo, PID reutilizado, permisos
insuficientes, inicio de proceso no verificable, catálogo corrupto o checkpoints
inciertos impiden recuperar. Los nuevos locks incorporan token, transacción,
PID, inicio del proceso obtenido del sistema operativo e identidad física.
Si no se puede consultar el inicio, guardan `processStart:null` y la recuperación
explícita queda bloqueada. Los UUID antiguos siguen siendo inspeccionables y
compatibles con las pruebas de recuperación automática anteriores; esta ruta
explícita no recupera UUID sin inicio de proceso verificable. La edad nunca
demuestra abandono. No fabricar metadatos para convertir un lock antiguo.

La recuperación copia los bytes exactos del catálogo a un respaldo privado,
lo sincroniza y verifica antes de archivar lock, intent y temporales en
`runtime/settings-write-explicit-UUID/`. No promueve temporales, cambia estados,
recupera `execution.lock` ni reanuda tareas. Devuelve `executionsResumed:false`
y `temporaryPromoted:false`. Una decisión consumida no se reutiliza. En Windows
Node no permite fsync de directorios: la salida indica `directorySync:not_supported`;
los archivos y recibos sí se sincronizan. La durabilidad ante pérdida de energía
debe validarse por separado en cada plataforma.

Si hay efectos parciales, el código de salida es no cero y el JSON informa
`recovered:false`, etapa comprometida (`committed`), archivo, lista `moved` y
`guardRetained`. Conserva guard, respaldo, originales y archivo. `failure.json`
puede faltar si también falla su escritura. Inspeccionar otra vez sigue siendo
posible, pero este candidato no implementa continuación de una recuperación
parcial: requiere un procedimiento específico revisado y autorizado. No borrar
el guard, mover evidencia, repetir decisiones ni usar `recover-lease` para
desbloquearla. La reanudación y recuperación de reserva permanecen separadas.

El candidato incorpora `data.json.write-intent`, vinculado mediante SHA-256 al
propietario de ejecución, identidades físicas y catálogo previo/preparado.
Al arrancar en Obsidian, archiva automáticamente solo una escritura demostrada
del propietario ausente y con catálogo e históricos seguros. Conserva el
principal confirmado y todos los restos en `runtime/settings-write-recovery-TOKEN`
con recibo; no promueve temporales ni reanuda ejecuciones. El cierre o recarga
durante un guardado se cancela hasta terminar: esperar el aviso y repetir la
acción. No convertir ese aviso en una orden de matar el proceso.

Un lock antiguo sin prueba, PID vivo/reutilizado/no verificable, catálogo o
prueba alterados, incertidumbre histórica, actualización pendiente o fallo
parcial siguen bloqueando. Conservar la evidencia y diagnosticar el caso exacto.
La recuperación automática del plugin no autoriza al agente a borrar archivos,
recuperar otras reservas, aceptar efectos desconocidos ni promover temporales.
`recover-lease` conserva su autorización humana específica. Metadatos incompletos
tras un corte eléctrico pueden necesitar intervención. No atribuir esta
protección al paquete publicado 1.6.9 ni a instalaciones anteriores: verificar
los hashes del candidato, su entrega y la instalación antes de afirmarlo.


## Merge review (candidato 1.7.28)

En una página de worktree disponible, **Merge review** permite elegir como destino otra rama local ya abierta en un worktree del mismo repositorio. Muestra rama, commit y carpeta de ambos lados. AutoOC ejecuta Git desde los botones; no hay que copiar órdenes a una terminal.

1. **Start merge** aplica el commit de origen en la carpeta de destino y se detiene antes del commit, incluso si sería fast-forward. Requiere ambos árboles limpios y sin actividad conocida. No hace autostash ni sobrescribe archivos ignorados.
2. Si hay conflictos, muestra los archivos reales sin declarar éxito. **Open target in VS Code** abre el destino; **Copy target path** permite utilizar otro editor. Resuelve, revisa y prepara los archivos en ese editor y ejecuta tus pruebas. Current es el destino; Incoming, el origen. AutoOC no elige resoluciones ni prepara archivos automáticamente.
3. **Recheck conflicts** inspecciona de nuevo Git. **Complete merge** crea el commit con el mensaje de merge predeterminado cuando no quedan conflictos ni ediciones rastreadas sin preparar. Conserva los hooks y la configuración de firma de Git; un error se muestra y no provoca un reintento automático.
4. **Abort merge** cancela el merge después de marcar la aceptación de pérdida de las ediciones de resolución. La confirmación se reinicia al volver a revisar. Cerrar el diálogo no aborta Git.
5. **Already integrated / Integration verified** comprueba primero que el commit de origen es ancestro del destino, aunque haya sesiones o archivos locales pendientes. No repetir el merge ni commitear configuración del plugin para acreditarlo. **Review archiving** abre la revisión independiente de archivo; después de archivar, **Remove worktree** permite retirar la carpeta limpia conservando rama e historial. Squash/rebase no se acreditan automáticamente; la ascendencia no certifica las pruebas.

Cada operación vuelve a comprobar la revisión, las ramas, los commits, el contenido del índice y los cambios rastreados durante un merge. Si han cambiado, exige revisar otra vez. En el candidato 1.7.29, las consultas automáticas mantienen el contenido y los controles sin alternar su habilitación. Una acción explícita sí bloquea los controles durante su ejecución; sus comprobaciones Git siguen vigentes. Las respuestas de consultas anteriores a esa acción se descartan. Ante un fallo de consulta, conservar el contexto visible y reintentar antes de utilizar acciones antiguas. Ante un fallo o interrupción de una operación, revisar el estado existente; no borrar locks ni repetir órdenes por inferencia. Con `pageManagement:1`, usar los equivalentes CLI documentados arriba.

Mantén pausadas las programaciones y detenidos los escritores externos, tareas, CLI y servicios de ambas carpetas hasta completar o abortar. La reserva de AutoOC no excluye procesos Git externos. Entre operaciones se libera la preparación de página para permitir revisar y probar; la siguiente acción revalida la actividad.

La previsualización usa `git merge-tree --write-tree`: puede crear objetos sin referencia, pero no modifica ramas, índice ni archivos. Con drivers personalizados o `merge.renormalize`, o sin un Git compatible, indica **Preview unavailable**; permite inspeccionar después un merge iniciado con otra herramienta. Muestra hasta 150 archivos y 12 000 caracteres de detalles. No cambia el esquema del catálogo ni el JSON de tareas/workflows.

## Import y CLI desde Overview

Import está disponible también en Overview: abre la importación habitual al catálogo compartido de tareas/workflows, con sus validaciones y guardado existentes. No crea copias por página ni requiere seleccionar un worktree.

CLI abre Choose CLI workspace. Hay que pulsar Use workspace en Main workspace o una página activa; se muestran nombre, ruta y rama registrada cuando corresponde. Las páginas archivadas o con retirada pendiente/completada no se ofrecen. Abrir el selector o cancelar no inicia procesos ni guarda preferencias. Si la página o carpeta cambió mientras el selector estaba abierto, se pide cerrarlo y elegir de nuevo.

La elección abre el lanzador CLI existente o recupera su terminal viva. Se conservan identidad de página, carpeta y reservas; Overview permanece como vista seleccionada. Main conserva su lanzador y su selección de carpeta habituales. Las comprobaciones del motor/propietario se siguen haciendo al lanzar la sesión. No cambia el esquema JSON ni los workflows programados.

## Tareas CLI interactivas dentro de una página (candidato 1.7.28)

Para abrir un agente sin una tarea guardada, utiliza **CLI in this page**: la carpeta del worktree se conserva aunque cambies de pestaña. Para ejecutar una tarea guardada, abre sus controles y usa **Run task here**. Si la seleccionaste dentro de un workflow, **Run this task only** ejecuta únicamente esa tarea interactiva como ejecución independiente de la página, con su carpeta y objetivo; no ejecuta los pasos anteriores ni posteriores. Los historiales de ambas ejecuciones se muestran separados.

Los workflows de varios pasos con una CLI interactiva siguen bloqueados: abrir una terminal no demuestra que el agente haya terminado. Una tarea con carpeta fija fuera de la página, cambios de rama configurados, una sesión pendiente o un ejecutable no disponible también puede rechazarse. Deja la carpeta de la tarea sin configurar si debe heredar la página; esto se decide en su definición compartida, no se cambia automáticamente. Los errores de lanzamiento quedan visibles en el diálogo para poder consultarlos. El botón de CLI manual no transmite el prompt de una tarea: para recibirlo, utiliza la tarea guardada.

## Recuperación de un alta parcial y carpetas retiradas (candidato)

La validación omite únicamente Pages archivadas con `worktreeRemoval.status: "removed"`. Conserva la comprobación física de duplicados de las demás Pages. Una carpeta ausente o inaccesible devuelve `PAGE_DIRECTORY_UNAVAILABLE`, con `diagnostic.pageId` y `diagnostic.directory`; hay que revisar esa Page. Se comprueba antes de crear Git y al registrar.

Para una creación cuyo worktree existe pero cuya Page no se registró, después de revisar sus efectos y autorizar la recuperación:

```text
node CLI recover-page-request --vault ROOT --request-id REQUEST_ID
node CLI inspect-page-request --vault ROOT --request-id REQUEST_ID
```

Se requiere `pageCreationRecovery:1` en la CLI y en el propietario cargado. Se utiliza la petición durable original: mismo `requestId`, `pageId`, datos de requisito e historial; no editar el recibo ni generar otra solicitud. El propietario verifica repositorio, carpeta reservada, rama, registro Git y ausencia de otra Page vinculada. Conserva los errores previos en `recoveryHistory` y registra la Page existente sin ejecutar `git worktree add`, checkout, borrados ni lanzamientos (aunque la solicitud original incluyera `launch`). En recibos antiguos que no conservaron el commit base no se inventa ese dato. La recuperación de un lanzamiento iniciado está excluida.

Las sesiones CLI de Main pueden permanecer abiertas al crear un worktree independiente y al archivar, retirar o eliminar una Page ajena. Las sesiones en la carpeta afectada, rutas no verificables, operaciones de catálogo y ejecuciones no resueltas mantienen sus bloqueos. Merge conserva sus comprobaciones sobre el destino. La actualización del paquete sigue requiriendo su propio procedimiento de inactividad.

## Distribuir workflows vinculados — piloto 1.7.30

Comprobar `workflowSharing: 1` en la CLI y en el propietario compatible cargado.
Operar únicamente sobre los proyectos y la carpeta compartida autorizados. Una
carpeta compartida contiene prompts y código de confianza: revisar secretos o
rutas incrustados antes de publicar. No copiar `data.json` entre proyectos.

```text
node CLI share-workflows --vault ABS_VAULT --status
node CLI share-workflows --vault ABS_VAULT --request ABS_REQUEST_JSON
```

El archivo contiene una sola acción, como los ejemplos siguientes. Los UUID y
hashes de las acciones posteriores deben obtenerse del estado y la revisión
reales; no inventarlos. Máximo 48.000 bytes por solicitud y 1.000 definiciones por
colección, con dependencias y contenido completo hasta 16 MiB. No truncar.

```json
{"action":"connect","directory":"C:\\Dev\\AutoOC-Shared","projectName":"Inncrea","allowPush":false}
```

Conectar ambos proyectos a la misma carpeta. Autorizar `allowPush:true` en el
destino solo si el encargo permite que otros proyectos vinculados distribuyan
código allí. Cada instalación obtiene identidad propia; reconectar una copia de
un catálogo antes de usarla como otro proyecto.

```json
{"action":"publish","workflowIds":["ID_LOCAL_WORKFLOW"],"taskIds":[],"name":"SDLC","note":"Primera versión probada","expectedParent":null}
```

`publish` incorpora tareas y workflows descendientes. Para publicar mejoras de
una colección existente, añadir `bundleId` y usar su hash instalado como
`expectedParent`; conservar sus miembros vinculados en la selección. Rechazar
una base anterior a la versión publicada más reciente. Publicar no ejecuta ni
distribuye automáticamente; no repetir una publicación incierta.

Revisar en el destino con `action:"review"`, `bundleId`, `revision` y `hash`
obtenidos de `status.collections`. Para vincular copias existentes, proporcionar
`mapping`, cuyas claves son `task:UUID_COMPARTIDO` o `workflow:UUID_COMPARTIDO` y
cuyos valores son IDs locales elegidos expresamente. No deducir identidad por
nombre: se rechaza una creación nueva si ya existe ese nombre. Conservar el
`mapping` resuelto y el `reviewHash` de la respuesta.

Aplicar con `action:"apply"`, los mismos selectores, `mapping`, `reviewHash`,
`replaceLocal` y `acceptPermissions`, ambos booleanos obligatorios. Revisar el
contenido entrante y los permisos; no fijarlos a `true` por defecto. Las nuevas
definiciones quedan desactivadas y con horario manual. Las existentes conservan
IDs, historial, modelos/agentes, directorios, activación y horarios. Una copia
local previa queda en `runtime/sharing-backups/`. Un cambio posterior a la
revisión invalida la operación; no quitar la guarda.

Distribuir desde el origen con `action:"distribute"`, `bundleId`, `revision`,
`hash`, `replaceLocal` y `targets:[{"projectId":"UUID_DESTINO","localHash":"HASH_OBSERVADO"}]`.
Obtener cada `localHash` de `status.projects[].bindings[]`; conservar la selección
revisada. El origen debe tener instalada esa versión y el destino debe estar
vinculado y permitir distribución. `replaceLocal:true` autoriza únicamente los
cambios locales observados: no anula un cambio posterior, una ejecución afectada
ni una ampliación de permisos/motor, que necesita revisión local.

Consultar `status.deliveries[].receipt`: `pending` puede indicar proyecto cerrado
o ejecución afectada; `review` exige inspección local; `rejected` no se aplica;
`applied` se emite tras guardar. No tratar el envío como instalación. El plugin
conectado consulta aproximadamente cada 30 segundos; no hay un daemon con el
proyecto cerrado. No hace falta cerrar terminales ajenas para actualizar.

Conservar el `requestId` del transporte y consultar `inspect-request`/`follow`
ante una respuesta incierta. `--include-output true` recupera el resultado de
distribución en `result`; no reenviar automáticamente. Una advertencia de estado
compartido desactualizado no revierte un guardado confirmado. Un bloqueo de
publicación interrumpida se inspecciona; no borrar `publish.lock` por antigüedad.

El piloto no elimina miembros retirados ni combina modificaciones de código,
no permite volver atrás instalando una revisión anterior y no acredita LAN real
por pasar una prueba local. Publicar una nueva versión revisada para revertir
definiciones. Los metadatos de distribución no pertenecen al JSON importable de
los creadores de tareas/workflows.
