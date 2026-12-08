// Mermaid diagram templates for the command palette ("Insert diagram: …"):
// a small working example of each kind, to edit instead of writing from scratch.
// The example texts follow the UI language (they become note content).
import { EditorSelection, type EditorState, type TransactionSpec } from '@codemirror/state';

export const DIAGRAMS = [
	'flowchart',
	'sequence',
	'mindmap',
	'gantt',
	'pie',
	'class',
	'state',
	'er',
	'timeline'
] as const;
export type DiagramKind = (typeof DIAGRAMS)[number];

type Lang = 'en' | 'es';

const TEMPLATES: Record<Lang, Record<DiagramKind, string>> = {
	en: {
		flowchart: `flowchart TD
    %% TD = top to bottom (LR = left to right). A[box]  B{question}  -->|label|
    A[Start] --> B{Is it working?}
    B -->|Yes| C[Great]
    B -->|No| D[Fix it]
    D --> B`,
		sequence: `sequenceDiagram
    %% ->> message, -->> reply
    participant A as Alice
    participant B as Bob
    A->>B: Hello Bob, how are you?
    B-->>A: Fine, thanks!`,
		mindmap: `mindmap
  %% Indentation sets the level
  root((Main idea))
    Topic one
      Detail
    Topic two
      Detail
      Detail`,
		gantt: `gantt
    %% task : id, start date, duration (or "after id")
    dateFormat YYYY-MM-DD
    title Project plan
    section Phase 1
    Research :a1, 2026-01-05, 7d
    Design   :a2, after a1, 5d
    section Phase 2
    Build    :after a2, 10d`,
		pie: `pie title Time spent
    %% "label" : value
    "Reading" : 45
    "Writing" : 35
    "Other" : 20`,
		class: `classDiagram
    %% <|-- inherits, *-- contains
    class Animal {
      +String name
      +speak()
    }
    Animal <|-- Dog
    Animal <|-- Cat`,
		state: `stateDiagram-v2
    %% [*] is the start or the end
    [*] --> Draft
    Draft --> Review : submit
    Review --> Draft : changes
    Review --> Published : approve
    Published --> [*]`,
		er: `erDiagram
    %% ||--o{ = one to many
    AUTHOR ||--o{ BOOK : writes
    BOOK {
      string title
      int year
    }`,
		timeline: `timeline
    %% period : event (: another event)
    title History
    2020 : First idea
    2022 : First version : First users
    2024 : Version 2`
	},
	es: {
		flowchart: `flowchart TD
    %% TD = de arriba abajo (LR = de izquierda a derecha). A[caja]  B{pregunta}  -->|etiqueta|
    A[Inicio] --> B{¿Funciona?}
    B -->|Sí| C[Genial]
    B -->|No| D[Arreglarlo]
    D --> B`,
		sequence: `sequenceDiagram
    %% ->> mensaje, -->> respuesta
    participant A as Ana
    participant B as Bruno
    A->>B: Hola Bruno, ¿qué tal?
    B-->>A: Bien, ¡gracias!`,
		mindmap: `mindmap
  %% La sangría marca el nivel
  root((Idea principal))
    Tema uno
      Detalle
    Tema dos
      Detalle
      Detalle`,
		gantt: `gantt
    %% tarea : id, fecha de inicio, duración (o "after id")
    dateFormat YYYY-MM-DD
    title Plan del proyecto
    section Fase 1
    Investigar :a1, 2026-01-05, 7d
    Diseñar    :a2, after a1, 5d
    section Fase 2
    Construir  :after a2, 10d`,
		pie: `pie title Tiempo dedicado
    %% "etiqueta" : valor
    "Leer" : 45
    "Escribir" : 35
    "Otros" : 20`,
		class: `classDiagram
    %% <|-- hereda, *-- contiene
    class Animal {
      +String nombre
      +hablar()
    }
    Animal <|-- Perro
    Animal <|-- Gato`,
		state: `stateDiagram-v2
    %% [*] es el inicio o el final
    [*] --> Borrador
    Borrador --> Revision : enviar
    Revision --> Borrador : cambios
    Revision --> Publicado : aprobar
    Publicado --> [*]`,
		er: `erDiagram
    %% ||--o{ = uno a muchos
    AUTOR ||--o{ LIBRO : escribe
    LIBRO {
      string titulo
      int anio
    }`,
		timeline: `timeline
    %% periodo : evento (: otro evento)
    title Historia
    2020 : Primera idea
    2022 : Primera versión : Primeros usuarios
    2024 : Versión 2`
	}
};

/** The full fenced block for `kind`, examples in `lang`. */
export function diagramTemplate(kind: DiagramKind, lang: Lang): string {
	return '```mermaid\n' + TEMPLATES[lang][kind] + '\n```';
}

/**
 * Insert `block` as its own paragraph at `pos` (default: the cursor), with a
 * blank line before and after unless the document already has one there.
 * The cursor ends on the block's first line inside the fence.
 */
export function insertBlock(state: EditorState, block: string, pos?: number): TransactionSpec {
	const sel = state.selection.main;
	const from = pos ?? sel.from;
	const to = pos === undefined ? sel.to : from;
	const before = state.sliceDoc(0, from);
	const after = state.sliceDoc(to);
	// Line breaks needed so a blank line separates the block from its neighbours.
	const lead = before === '' ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
	const trail = after === '' ? '\n' : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
	const insert = lead + block + trail;
	const firstLineEnd = block.indexOf('\n', block.indexOf('\n') + 1);
	const cursor = from + lead.length + (firstLineEnd < 0 ? block.length : firstLineEnd);
	return {
		changes: { from, to, insert },
		selection: EditorSelection.cursor(cursor),
		scrollIntoView: true
	};
}
