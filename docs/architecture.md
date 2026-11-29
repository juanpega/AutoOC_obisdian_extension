# Architecture

## High-Level Overview

La creación asistida usa `ai-draft-modal.ts`, `ai-draft-runner.ts` y `ai-draft.ts`. La generación es una sesión de autoría separada del scheduler, las reservas y los journals de ejecución: trabaja en un directorio temporal del sistema, usa la autenticación de la CLI elegida, limita herramientas y se cancela al cerrar el formulario o descargar el plugin. El prompt integrado sigue disponible para copiarlo manualmente. La salida se valida y se proyecta mediante una lista explícita de campos, con nuevas identidades, programación manual y permisos de código inicialmente desactivados. El editor conserva las tareas nuevas fuera del catálogo y las publica junto con el workflow revisado en un único guardado. El creador asistido admite cadenas secuenciales editables; rechaza bifurcaciones en lugar de perderlas al guardar. La importación general conserva su contrato de grafos.

La concurrencia se admite en `execution-coordinator.ts` dentro de un único host con una única reserva global. Antes de crear el journal se reservan definición, todas las tareas referenciadas, directorios físicos y repositorios Git comunes. Se admite un máximo de dos sesiones con política explícita `independent`; la ausencia de política equivale a `exclusive`. Code con capacidades amplias, modos interactivos y evaluación por modelo son exclusivos. Las rutas y metadatos se vuelven a verificar antes de efectos. No hay ramas paralelas dentro de un workflow ni escritores autónomos competidores.

`catalog-transaction.ts` serializa carga, proyección, reemplazo atómico y publicación confirmada. Los guardados del plugin participan en esa misma secuencia y se registran sincrónicamente como pendientes para actualización y descarga. `SettingsWriter` mantiene sus fingerprints, locks e intenciones de recuperación. Cada sesión conserva su definición congelada, controlador, journal, revisión y salida; las publicaciones internas actualizan la base común, mientras los cambios externos o locales sin guardar causan conflicto explícito. Los errores posteriores al journal retienen la reserva de recursos y no permiten repetir el efecto.

El plugin mantiene una colección de sesiones; la parada, aprobación y salida se buscan por identidad. El buzón CLI anuncia `concurrentExecutions: 2` y mantiene publicaciones y cancelaciones por requestId. La descarga bloquea la admisión, cancela y drena todas las sesiones y conserva la reserva global ante incertidumbre. El límite es compartido entre scheduler, Play y CLI delegada. Una instalación con propietario CLI externo permite consultar el catálogo guardado, sin transferencia automática de ejecución.

### Historical inspection versus operational authority (development candidate)

Before creating a fresh journal, `code-workflow-host.ts:executeTimedWorkflow`
uses `readExecutionCheckpoint` to classify prior local evidence. The reader checks
checkpoint structure, run identity and associated snapshot integrity without
operationally opening the historical run. This allows unrelated, valid copied
Windows disposition history to remain readable during new saved-task admission.
It does not migrate historical paths or transfer the old installation's authority.

Installed execution passes historical run dependencies from the selected and
referenced task/workflow bindings; Page execution passes prior runs on the same
Page, including other sources. Before creating any new journal, shared-host
admission calls `assertDispositionApplicable` for dispositions on these dependencies
or the same workflow identity. A fresh owner or missing binding does not authorize
same-workflow reuse. Unrelated copied history remains readable without granting
authority to replace bindings or release Page resources.

Explicit operational opens still use `ExecutionJournal.open`, which calls
`assertDispositionApplicable` against the selected physical runtime. Coordinator
reservations and definition/binding checks remain separate requirements; historical
readability is not authorization to replace a binding, reuse an old resource, or
release another owner's reservation. New attempts have their own run identity.
Unfinished or uncertain undisposed work and invalid evidence still block unsafe
effects. A different task ID alone is not proof of independence.

Interactive task completion records a launch acknowledgement, not the provider's
functional result. Terminal exit/close and successful session-claim cleanup must
be observed independently. Even zero live sessions and terminal claims do not
establish global idle: pending writes or retained execution ownership can still
require reconciliation. Neither this admission change nor terminal cleanup
authorizes deleting locks or historical evidence.

### Separación de consulta, ejecución y mantenimiento (1.7.2)

`execution-files.ts` agrupa los auxiliares de OpenCode en `<workingDirectory>/.autooc/auxiliary/{interactive,runtime}-<id>`. Mantiene los prompts dentro del directorio de trabajo y conserva el CWD del motor. Solo este subdirectorio tiene reglas Git propias; no se cambia ningún catálogo o configuración de `.autooc`, ni el `.gitignore` del proyecto. Las rutas administradas rechazan enlaces y junctions.

Un cierre confirmado o un fallo anterior al lanzamiento permite registrar `autooc-cleanup.json` y eliminar exclusivamente los nombres auxiliares conocidos. Al crear otra ejecución se reintentan recibos completos y válidos; el tiempo, un PID ausente o el nombre de una carpeta no autorizan la limpieza. Los archivos inesperados y los intentos inciertos permanecen. En Windows, el observador interactivo hace la limpieza final si el host ya terminó; el runner deja un recibo de cierre como alternativa si el observador desapareció. No se barren ni migran automáticamente las antiguas carpetas de la raíz.

La admisión del motor puede fallar sin impedir registrar y abrir el panel. `panel-catalog.ts` lee una instantánea del archivo confirmado con lectura y análisis cooperativos. Publica únicamente identidades, nombres, estados y vínculos de ejecución; no adopta esa instantánea en `SettingsWriter`, proyecta journals, carga secretos, migra ni guarda datos. Si la lectura falla, la consulta lo indica y no ofrece un catálogo vacío como sustituto. En este modo no se registran edición, scheduler ni recepción CLI; se mantienen consulta, refresco, diagnóstico, reintento del motor y búsqueda de actualizaciones.

`package-maintenance.ts` comprueba guardados incompletos y marcadores de actualización. El instalador mantiene la reserva exclusiva, la identidad física, la integridad de los siete archivos y la restauración ante errores. El host comprueba además sus procesos, sesiones, finalizaciones, ediciones, peticiones CLI y escrituras pendientes antes y después de descargar. Un estado histórico `running`, `in_flight` o cancelado no demuestra actividad real y no obliga a resolver el intento para sustituir los artefactos. La actualización nunca reanuda tareas ni acepta sus efectos desconocidos.

`maintain-release --install` aplica esa operación desde un paquete separado y conserva los históricos. `--decisions` sigue disponible para decisiones administrativas expresas, independientes de la necesidad de actualizar. La recuperación, ejecución, reanudación y liberación ordinaria del motor conservan sus comprobaciones de continuidad y efectos pendientes. El panel de consulta no concede permisos de escritura ni de ejecución.

La ubicación de la ejecución compartida se valida en `installed-workflow-location.ts`. `runInstalledWorkflow` acepta `installationDirectory` opcional (absoluto o relativo al vault); si se omite, usa `.obsidian/plugins/auto-oc`. Una selección explícita inválida falla sin alternativa. El resolvedor comprueba contención, componentes de directorio, catálogo y runtime sin crear archivos; solo el inicio de ejecución crea el runtime. Se rechazan enlaces simbólicos y junctions en los componentes de instalación.

El plugin obtiene esa ubicación de `app.vault.configDir` y `manifest.id`, la vincula a su reserva y la reutiliza para guardar/cargar el catálogo, ejecutar, recuperar journals y responder aprobaciones. Una reserva de otra instalación se rechaza antes de leer el catálogo o iniciar efectos. Cambiar la selección durante la reserva requiere una recarga segura. El bundle autónomo exporta el resolvedor; la interfaz CLI mantiene su selección predeterminada explícita. El almacén histórico se conserva sin modificaciones; Secrets se ha retirado, como se detalla más abajo.

AutoOC is an Obsidian desktop plugin that schedules, runs, and monitors OpenCode CLI tasks from inside an Obsidian vault. The plugin is implemented primarily in `main.ts`, bundled into `main.js`, and loaded by Obsidian using `manifest.json`.

The system has three main runtime surfaces:

- The Obsidian sidebar view (`AutoOCView`) for dashboard, tasks, workflows, logs, imports, exports, and controls.
- The plugin controller (`AutoOCPlugin`) that owns settings, scheduling, task execution, workflow execution, updates, and integrations.

Obsidian conserva la configuración de tareas y workflows. Secrets se ha retirado: el archivo histórico queda separado y no se borra, reescribe, migra ni exporta.

The plugin launches OpenCode as an external process. On Windows, non-interactive tasks are launched through temporary PowerShell scripts started by `wscript.exe` so execution is detached from Electron and does not show a console window. Output is written to temporary files, polled by the plugin, redacted, stored in settings, and optionally copied to `.opencode/logs/<taskId>/`.

## Main Components

- `AutoOCPlugin` in `main.ts`: the central plugin class. It loads and migrates settings, registers Obsidian commands and views, schedules due checks, launches tasks, runs workflows, installs Ralph Loop / `autooc-mcp`, checks for updates, and saves state.
- `AutoOCView` in `main.ts`: the Obsidian `ItemView` used for the user interface. It renders dashboard, tasks, workflows, secrets, logs, and action buttons. It delegates mutations and execution to `AutoOCPlugin`.
- Task model: `ScheduledTask` describes either an OpenCode task or a reusable JavaScript code task. It includes prompt/code, model, agent, schedule, status, output, working directory, branch options, and optional terminal/file/vault permissions for code tasks.
- Modelo de workflow: `Workflow` contiene nodos `WorkflowStep` de tipo `task`, `workflow`, `delay` o `code`. Las transiciones pueden ser `default`, `force`, `eval` o `conditional`.
- Anidamiento: `workflow-nesting.ts` resuelve la clausura de referencias `workflowId`, rechaza ciclos y genera un plan interno con identidades separadas por invocación y límites de entrada/retorno. `workflow-definition.ts` incorpora las definiciones descendientes y sus tareas al hash; los workflows sin hijos conservan sus bytes históricos. `workflow-session.ts` utiliza un único journal y ámbitos locales de entrada/salidas. Los límites internos no ejecutan efectos y pueden continuar tras una interrupción; las hojas conservan la reconciliación habitual. La proyección del catálogo agrega el progreso al paso padre y preserva el historial independiente de los hijos. El coordinador reserva todas las identidades de workflow y tarea alcanzables.
- Workflow runner: `runWorkflow()`, `runWorkflowStepById()`, `runWorkflowStep()`, `runTaskStep()`, `runDelayStep()`, `runCodeStep()`, `completeStep()`, and `resolveNextStep()` coordinate step execution and route to the next step.
- Task runner: `runTask()` launches OpenCode tasks or delegates to `runCodeTask()` for local JavaScript code tasks. Non-interactive OpenCode output is collected through temporary files.
- Code execution sandbox: code tasks and code workflow steps use Node `vm.runInContext()`. Optional APIs expose vault-local file operations, broader filesystem operations, and terminal execution when the task/step explicitly enables them.
- `LegacyOutputRedaction` en `legacy-output-redaction.ts`: componente interno de solo lectura para enmascarar valores históricos conocidos. No expone gestión, PIN, valores ni variables de entorno.
- Herramientas de construcción y distribución: `esbuild.config.mjs` construye `main.js`, `autooc-cli.cjs` y `autooc-runtime.cjs`; `scripts/release-artifacts.mjs` genera y verifica la integridad de los siete artefactos. `scripts/package-release.mjs` crea el ZIP multiplataforma mediante `npm run pack:release`. `deploy.mjs` instala el paquete en una bóveda autorizada; no es un comando de consulta.
- Library files: `library/index.json` and sibling JSON files provide importable sample/task workflow packages fetched from the repository URL configured in settings.

## Repository Structure

```text
.
├─ main.ts                         # Primary TypeScript source for plugin logic and UI
├─ main.js                         # Built plugin bundle loaded by Obsidian
├─ manifest.json                   # Obsidian plugin metadata
├─ styles.css                      # Plugin styles loaded by Obsidian
├─ package.json                    # npm scripts and dev dependencies
├─ tsconfig.json                   # TypeScript compiler options
├─ esbuild.config.mjs              # Bundle configuration
├─ deploy.mjs                      # Local vault deployment helper
├─ scripts/
│  ├─ release-artifacts.mjs         # Integridad y copia de los siete artefactos
│  ├─ package-release.mjs           # Empaquetado ZIP multiplataforma
│  ├─ measure-catalog-responsiveness.cjs    # Diagnóstico sintético del catálogo
│  └─ measure-historical-responsiveness.cjs # Diagnóstico sintético de históricos
├─ library/                        # Importable task/workflow library metadata and examples
├─ release/                        # Built release zip artifacts
└─ docs/                           # Project documentation
```

The project does not currently use a `src/` directory. Most runtime code lives in one large `main.ts` file.

## Core Flow

1. Obsidian loads `main.js` using `manifest.json`.
2. `AutoOCPlugin.onload()` llama a `loadSettings()`, carga el enmascarador histórico de solo lectura y registra la vista, comandos, configuración, programación y comprobaciones de arranque y actualización.
3. The scheduler calls `runDueAll()` every 5 seconds and once after layout readiness. It finds due tasks and workflows with schedule helpers.
4. A user or scheduler starts a task with `runTask()`.
5. If the task is an OpenCode task, the plugin builds OpenCode arguments, launches the process, polls temp files, redacts secret values, updates task status/output, and writes logs if enabled.
6. If the task is a code task, `runCodeTask()` executes JavaScript in a `vm` sandbox and updates the task state from the returned output variable.
7. A user or scheduler starts a workflow with `runWorkflow()`.
8. The workflow runner finds an entry step, tracks per-step runtime output in an in-memory `workflowRuntime` map, executes each step by kind, then resolves the next step using transitions.
9. UI views are refreshed after mutations to reflect the settings model.

## Data Flow

```text
Obsidian settings storage
  -> AutoOCSettings
  -> AutoOCView / VisualBuilderModal
  -> user edits tasks and workflows
  -> AutoOCPlugin.saveSettings()
  -> Obsidian settings storage

Task execution
  -> ScheduledTask
  -> OpenCode args or VM sandbox
  -> temp files / sandbox result
  -> redaction and normalization
  -> ScheduledTask.output/status
  -> optional .opencode/logs/<taskId>/latest.log

Workflow execution
  -> Workflow.steps
  -> runtime stepOutputs map
  -> task/workflow/delay/code step output
  -> transition resolver
  -> next step or workflow completion

Salidas del plugin
  -> LegacyOutputRedaction
  <- archivo histórico conservado (solo lectura)
  -> descifrado en memoria solo para enmascarar
  -> salida enmascarada antes de mostrar o guardar
```

Settings are the canonical persisted state for tasks, workflows, runtime status, outputs, dashboard positions, OpenCode defaults, scheduling, logs, and library URL. Secrets intentionally live outside settings.

## External Dependencies

- Obsidian plugin API: provides `Plugin`, `ItemView`, `Modal`, `PluginSettingTab`, `Notice`, settings persistence, workspace views, vault adapter writes, and UI primitives.
- Electron safeStorage: descifra valores históricos únicamente para enmascarar salidas cuando está disponible.
- Módulos Node: `child_process`, `fs`, `path`, `os`, `crypto` y `vm` permiten lanzar procesos, acceder a archivos, resolver rutas, mantener identidades y ejecutar código de confianza.
- OpenCode CLI: the primary external execution engine. The plugin expects `opencode` or a configured binary path and calls commands such as `opencode models`, `opencode agent list`, and `opencode run`.
- Ralph Loop: optional OpenCode plugin installed by editing `~/.config/opencode/opencode.json` and adding `opencode-ralph-loop`.
- `uv`: optional dependency needed to run the generated `autooc-mcp.py` FastMCP helper script.
- El antiguo puente MCP está retirado; las configuraciones de terceros no se modifican. El generador heredado ya no ofrece herramientas de credenciales.
- GitHub raw URLs: used for update checks, self-update downloads, and the default workflow/task library URL.
- Build-time dev dependencies: TypeScript, esbuild, Obsidian types, `builtin-modules`, `tslib`, and Node types.

## Configuration Model

Configuration is represented by the `AutoOCSettings` interface in `main.ts` and persisted by Obsidian through `loadData()` / `saveData()`.

### Execution-history retention

`retainResolvedExecutions` is an installation/catalog preference, shared by all
Pages and GUI/installed CLI/runtime entry points; it is not a task/workflow export
field. `execution-history.ts` resolves it before default merging in
`prepareSettingsSnapshot`: a confirmed new catalog defaults off, while an existing
catalog without the field retains the prior on behavior. Invalid/unreadable data
or a missing primary with recovery/runtime evidence must not initialize a fresh
catalog. Settings saves remain version checked.

`captureExecutionHistoryPolicy` captures the preference and physical installation
identity for each new journal. Resumed runs keep their recorded policy; legacy
evidence without a verifiable policy is protected. Toggling does not purge or
rewrite past evidence, disable checkpoints, or change workflow definition hashes.
The separate `logsEnabled` setting controls projected `.opencode/logs` files only.

`execution-history-cleanup.ts` supplies the common inventory/deletion service.
Installed and Page hosts call `maintainExecutionHistory` after terminal publication;
automatic cleanup considers only older eligible runs admitted with retention off.
The GUI's independent **Delete previous history…** review/confirmation can also
consider older retained-policy runs. Both paths protect latest/current output,
catalog/request/receipt references, active/pending/uncertain runs, abandonment and
disposition snapshots, and Page-removal recovery dependencies. Only verified
disposable Page rows and their journals/frozen definitions are removed together;
Page identities, completed removal evidence and shared catalog definitions remain.

Deletion rechecks the execution owner, physical identities, catalog version,
journal revision/bytes and complete runtime read set under `catalogTransaction`.
Changed, unreadable, linked/shared or foreign evidence is preserved rather than
guessed disposable. A partial failure requires fresh inspection, not blind retry.
`historyMaintenance` reports cleanup separately from execution: maintenance
failure must not replay effects or relabel completed work as failed.
Opening/reopening a vault never invokes a required purge or accepts unknown
effects; ownership and continuation/reconciliation guards still apply before
execution. See [usage and controls](../README.md#execution-history-retention-and-deletion)
and [Page history policy](work-pages.md#project-execution-history-policy).

Main settings include:

- `tasks`: array of `ScheduledTask` records.
- `workflows`: array of `Workflow` records.
- `opencodePath`: OpenCode binary path, defaulting to `opencode`.
- `defaultModel` and `defaultAgent`: defaults selected from dynamically loaded OpenCode models and agents.
- `workingDirectory`: default execution directory; falls back to the vault base path.
- `cmdTemplate`: legacy/preview command template field.
- `taskTimeoutSeconds`: soft timeout warning threshold, default 7200 seconds.
- `defaultInteractiveTerminal`: default for opening interactive CLI sessions.
- `logsEnabled`, `maxLogsPerTask`, and `logRetentionDays`: file log controls.
- `retainResolvedExecutions`: future-run resolved-history policy, with the compatibility and protection rules above.
- `libraryUrl`: base URL for importable library packages.
- `dashboardPositions`: persisted UI layout metadata.

`loadSettings()` also performs migration and cleanup: stale `running` tasks/workflows are marked failed, missing schedule fields are added, legacy linear workflow steps receive IDs/transitions/positions, and missing defaults are filled.

El archivo histórico `secrets.vault.json` permanece en la instalación seleccionada y nunca se escribe desde el enmascarador. No hay controles de gestión ni PIN. `requiresAutoOCSecrets` permanece en el modelo, exportaciones, hashes y ambos editores. `retired-dependency.ts` rechaza declaraciones verdaderas o mal tipadas en tareas, pasos y workflows completos antes del primer efecto, sin fallback clásico, también al continuar. No detecta dependencias ocultas en prompts o scripts.

Build configuration is separate:

- `esbuild.config.mjs` genera el bundle CommonJS de Obsidian manteniendo externos Obsidian/Electron/CodeMirror y los módulos de Node; también genera CLI/runtime para Node 18 y el descriptor de integridad del paquete completo.
- `tsconfig.json` enables strict null checks, ESNext modules for TypeScript input, ES6/DOM libs, and bundler module resolution.

Los dos scripts `measure-*-responsiveness.cjs` son herramientas manuales complementarias: reciben un bundle, una ruta de informe y un número de iteraciones. El primero mide carga, guardado y transiciones con un catálogo sintético; el segundo mide arranque y carga/guardado con históricos sintéticos vinculados a journals. Crean bóvedas temporales propias y usan dobles de Obsidian. Sus resultados no acreditan GUI real ni rendimiento con datos de usuario. No están conectados a npm y esa ausencia no demuestra obsolescencia; se conservan para diagnóstico y reproducción de mediciones.

## Extension Points

- Add or change task fields by updating `ScheduledTask`, classic UI modals/views, export/import, and migrations in `loadSettings()`.
- Add or change workflow fields by updating `Workflow`, `WorkflowStep`, import/export schema, and migration logic.
- Add workflow step behavior by extending `StepKind` and dispatch logic in `runWorkflowStep()`.
- Add transition behavior by extending `TransitionMode` and `resolveNextStep()`.
- Add library content by adding JSON packages under `library/` and registering them in `library/index.json`.
- Add new settings by extending `AutoOCSettings`, `DEFAULT_SETTINGS`, `AutoOCSettingTab`, and any relevant migration/default handling.
- Add OpenCode integrations through the existing process-launch path, but preserve argument separation before `--` so prompt text is not parsed as CLI flags.
- No restaurar gestión ni inyección de credenciales mediante el generador MCP heredado.

El editor WorkFlows es la superficie de edición. El Visual Builder se ha retirado; conservar compatibilidad del modelo y de los ciclos de importación/exportación JSON.

## Important Technical Decisions

- Most code is in `main.ts`. This keeps the plugin compact but makes impact analysis important because UI, data model, execution, settings, and integrations are tightly coupled.
- Non-interactive OpenCode execution is detached through PowerShell/VBScript on Windows and uses temp-file polling. This avoids Electron job-object termination and console window flashes, but it makes cleanup and polling behavior sensitive.
- OpenCode CLI arguments are built as arrays and prompt text is placed after `--` to avoid prompt content being interpreted as CLI options.
- Workflows are DAG-capable. The entry step is inferred from missing incoming transitions, with visual `position.x` used as a tie-breaker.
- Code tasks and code steps use Node `vm` with explicit optional capabilities. Vault access is constrained to the vault root, but broader file and terminal access can be enabled per task/step.
- Ningún lanzamiento, terminal ni evaluación recibe valores del almacén AutoOC. Se conserva el entorno ordinario y la autenticación del proveedor. El plugin enmascara valores históricos conocidos de cuatro o más caracteres cuando safeStorage permite descifrarlos, antes de mostrar o persistir salidas; avisa si la lectura o el descifrado son incompletos. No garantiza protección universal de credenciales externas ni en el host autónomo.
- Updates are implemented in-plugin by downloading `main.js`, `manifest.json`, and `styles.css` from GitHub raw URLs and writing into the plugin folder.

## Sensitive or Risky Areas

- `main.ts` is large and cross-cutting. Small model changes can affect scheduling, UI rendering, export/import, migrations, and execution.
- Workflow schema changes are risky. Update classic UI, import/export schema/version, and `loadSettings()` migrations together.
- Process launch code is risky because it handles shell quoting, temporary files, paths with spaces, branch commands, environment variables, and detached execution.
- Secret handling is sensitive. Do not log decrypted values, persist decrypted values, weaken redaction, or assume the UI PIN is the encryption key.
- Code task/step permissions are sensitive. `codeAllowFiles` and `codeAllowTerminal` intentionally allow broader access than vault-only APIs.
- Conditional and AI-evaluated workflow transitions can change control flow based on user code or model output. Changes should preserve failure behavior and timeouts.
- Update logic writes plugin files in the vault. Validate remote URLs, failure handling, and reload behavior carefully.
- `main.js` is generated output for Obsidian. Source changes should be made in `main.ts` unless intentionally updating release artifacts.
- Automated tests use Node's built-in test runner; run `npm test` (`node --test`) before release. For risky changes, add the smallest executable check and perform relevant manual Obsidian/OpenCode verification.

## Architecture Diagram

```mermaid
flowchart TD
    User[User in Obsidian] --> View[AutoOCView sidebar]

    View --> Plugin[AutoOCPlugin]

    Plugin --> Settings[Obsidian plugin settings\nAutoOCSettings]
    Plugin --> Scheduler[Due-check scheduler]
    Scheduler --> TaskRunner[Task runner]
    Scheduler --> WorkflowRunner[Workflow runner]

    WorkflowRunner --> TaskRunner
    WorkflowRunner --> DelayStep[Delay step]
    WorkflowRunner --> CodeStep[Code step VM]
    WorkflowRunner --> TransitionResolver[Transition resolver\ndefault/force/eval/conditional]
    TransitionResolver --> EvalOpenCode[OpenCode eval run]

    TaskRunner --> OpenCode[OpenCode CLI]
    TaskRunner --> CodeTask[Code task VM]
    TaskRunner --> TempFiles[OS temp files\nstdout/stderr/done/prompt]
    TempFiles --> TaskOutput[Task status/output]

    Plugin --> Redaction[LegacyOutputRedaction]
    SecretsFile[Archivo histórico conservado] --> Redaction

    Plugin --> Logs[.opencode/logs]
    TaskOutput --> Logs
    TaskOutput --> Settings

    Plugin --> Library[Remote/local library JSON]
    Plugin --> Updates[GitHub raw update files]

    Build[Build scripts] --> Bundle[main.js bundle]
    Bundle --> Obsidian[Obsidian plugin loader]
```
