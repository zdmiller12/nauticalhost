import { CATALOG, MAX_PIPELINE_STEPS, findTransform, type ParamSpec, type TransformSpec } from '../lib/logo/catalog';
import {
  DEFAULT_CANVAS_SIZE,
  DEFAULT_CIRCUMRADIUS,
  type GeometryResult,
} from '../lib/logo/geometry';
import { createNumericField, linkNumericFields } from '../lib/numeric-field';
import {
  AUTHOR_MAX,
  DESCRIPTION_MAX,
  SLUG_MAX,
  parseDefinition,
  type LogoDefinition,
} from '../lib/logo/definition';
import {
  buildPackage,
  packagePaths,
  type RasterSize,
} from '../lib/logo/package';
import { drawLogo } from '../lib/logo/render-canvas';
import type { RenderOptions } from '../lib/logo/render-svg';
import {
  DEFAULT_MITER_LIMIT,
  castStroke,
  type JoinStyle,
  type LogoGeometry,
  type SideStyle,
} from '../lib/logo/stroke';
import type { TransformStep } from '../lib/logo/transform';
import { runPipeline } from '../lib/logo/transform';

/**
 * Every element the widget binds to. Checked once up front so the rest of this
 * module can look elements up without null handling, and so the whole widget
 * stays inert on a page that does not contain it.
 */
export const REQUIRED_IDS = [
  'logo-author',
  'logo-canvas-color',
  'logo-canvas-opacity',
  'logo-catalog',
  'logo-curve-resolution',
  'logo-description',
  'logo-dissolve-band',
  'logo-download',
  'logo-interior-color',
  'logo-interior-opacity',
  'logo-manifest',
  'logo-match-interior',
  'logo-message',
  'logo-param-form',
  'logo-pipeline',
  'logo-preview',
  'logo-side-row-template',
  'logo-side-rows',
  'logo-sides',
  'logo-slug',
  'logo-step-count',
  'logo-uniform-joins',
  'logo-uniform-sides',
  'logo-vertex-row-template',
  'logo-vertex-rows',
];

const STEP_COUNT = 4;

/**
 * The side count the widget opens on. Set here rather than left to the markup's
 * `selected` attribute, so the widget's initial state is established in one
 * place — the same way `widget-balance-accounts.ts` sets its currency.
 */
const DEFAULT_SIDES = 6;

/** The joins section is addressed by attribute rather than id, so it is checked separately. */
const VERTEX_SECTION = '[data-logo-vertices]';

/** The numbering diagram for the side count currently chosen. */
const NUMBERING = '[data-logo-numbering]';

/**
 * What a side and a vertex look like before anyone touches them.
 *
 * Named here rather than built inline because they are reached for twice: when
 * a new side appears, and when "same for all" is re-checked over values that
 * have drifted apart.
 */
const DEFAULT_SIDE_STYLE: SideStyle = { color: '#0f172a', opacity: 1, width: 24 };
const DEFAULT_JOIN: JoinStyle = 'miter';

/** The limit each export field counts against, keyed by its `data-logo-count`. */
const COUNT_MAX: Record<string, number> = {
  author: AUTHOR_MAX,
  description: DESCRIPTION_MAX,
  slug: SLUG_MAX,
};

export function initDefineLogo(): void {
  if (
    REQUIRED_IDS.some((id) => document.getElementById(id) === null) ||
    document.querySelector(VERTEX_SECTION) === null
  ) {
    return;
  }

  const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
  const input = (id: string): HTMLInputElement => el<HTMLInputElement>(id);

  const author = input('logo-author');
  const canvasColor = input('logo-canvas-color');
  const canvasOpacity = input('logo-canvas-opacity');
  const curveResolution = input('logo-curve-resolution');
  const description = input('logo-description');
  const dissolveBand = input('logo-dissolve-band');
  const download = el<HTMLButtonElement>('logo-download');
  const interiorColor = input('logo-interior-color');
  const interiorOpacity = input('logo-interior-opacity');
  const manifest = el('logo-manifest');
  const matchInterior = input('logo-match-interior');
  const message = el('logo-message');
  const paramForm = el<HTMLFormElement>('logo-param-form');
  const pipelineList = el('logo-pipeline');
  const preview = el<HTMLCanvasElement>('logo-preview');
  const sidesSelect = el<HTMLSelectElement>('logo-sides');
  const sideRows = el('logo-side-rows');
  const sideTemplate = el<HTMLTemplateElement>('logo-side-row-template');
  const slug = input('logo-slug');
  const stepCount = el('logo-step-count');
  const uniformJoins = input('logo-uniform-joins');
  const uniformSides = input('logo-uniform-sides');
  const vertexRows = el('logo-vertex-rows');
  const vertexTemplate = el<HTMLTemplateElement>('logo-vertex-row-template');

  let sideStyles: SideStyle[] = [];
  let vertexJoins: JoinStyle[] = [];
  let pipeline: TransformStep[] = [];
  let currentStep = 1;

  /**
   * The controls standing for each entry in the lists above.
   *
   * Held rather than looked up so that "same for all" can write the other rows
   * in place. Re-rendering them instead would replace the very slider the
   * pointer is still holding, and the drag would die on the first move.
   */
  let sideControls: { color: HTMLInputElement; opacity: HTMLInputElement; width: HTMLInputElement }[] = [];
  let joinControls: HTMLSelectElement[] = [];

  const sides = (): number => Number(sidesSelect.value);
  const tolerance = (): number => Number(curveResolution.value);

  // --- model ---------------------------------------------------------------

  /** Grow or shrink the per-side lists to match the side count, keeping values. */
  const syncLists = (): void => {
    const count = sides();
    const joinCount = count === 1 ? 0 : count;
    while (sideStyles.length < count) {
      sideStyles.push({ ...(sideStyles[0] ?? DEFAULT_SIDE_STYLE) });
    }
    sideStyles.length = count;
    while (vertexJoins.length < joinCount) vertexJoins.push(vertexJoins[0] ?? DEFAULT_JOIN);
    vertexJoins.length = joinCount;
  };

  const definition = (): LogoDefinition => ({
    author: author.value,
    date: new Date().toISOString().slice(0, 10),
    definition: {
      canvas: {
        color: canvasColor.value,
        opacity: Number(canvasOpacity.value),
        size: DEFAULT_CANVAS_SIZE,
      },
      curveResolution: tolerance(),
      dissolveBand: dissolveBand.checked,
      interior: { color: interiorColor.value, opacity: Number(interiorOpacity.value) },
      shape: {
        circumradius: DEFAULT_CIRCUMRADIUS,
        sideStyles: sideStyles.map((entry) => ({ ...entry })),
        sides: sides(),
        vertexJoins: [...vertexJoins],
      },
      transformations: pipeline.map((step) => ({ op: step.op, params: { ...step.params } })),
    },
    description: description.value,
    slug: slug.value,
  });

  const options = (): RenderOptions => ({
    canvas: {
      color: canvasColor.value,
      opacity: Number(canvasOpacity.value),
      size: DEFAULT_CANVAS_SIZE,
    },
    definition: definition(),
    dissolveBand: dissolveBand.checked,
    interior: { color: interiorColor.value, opacity: Number(interiorOpacity.value) },
  });

  const geometry = (): GeometryResult<LogoGeometry> => {
    const cast = castStroke({
      circumradius: DEFAULT_CIRCUMRADIUS,
      curveResolution: tolerance(),
      miterLimit: DEFAULT_MITER_LIMIT,
      sideStyles,
      sides: sides(),
      vertexJoins,
    });
    if (!cast.ok) return cast;
    return runPipeline(cast.value, pipeline, tolerance());
  };

  // --- rendering -----------------------------------------------------------

  /**
   * Push the side model back into the controls.
   *
   * Setting `value` alone would leave each slider showing the old position, so
   * the number input is told it changed; `numeric-field.ts` listens for that
   * and moves its slider to match.
   */
  const showSideStyles = (): void => {
    sideControls.forEach((controls, index) => {
      const style = sideStyles[index];
      controls.color.value = style.color;
      controls.opacity.value = String(style.opacity);
      controls.width.value = String(style.width);
      for (const control of [controls.opacity, controls.width]) {
        control.dispatchEvent(new Event('input'));
      }
    });
  };

  const renderSideRows = (): void => {
    sideRows.replaceChildren();
    sideControls = sideStyles.map((style, index) => {
      const row = sideTemplate.content.firstElementChild!.cloneNode(true) as HTMLElement;
      row.querySelector('[data-logo-side-label]')!.textContent =
        sides() === 1 ? 'Edge' : `Side ${index}`;
      const controls = {
        color: row.querySelector<HTMLInputElement>('[data-logo-side-color]')!,
        opacity: row.querySelector<HTMLInputElement>('[data-logo-side-opacity]')!,
        width: row.querySelector<HTMLInputElement>('[data-logo-side-width]')!,
      };
      controls.color.value = style.color;
      controls.opacity.value = String(style.opacity);
      controls.width.value = String(style.width);
      // The template holds each numeric field's slider unwired, because this
      // markup was cloned rather than built by `createNumericField`.
      linkNumericFields(row);

      const apply = (): void => {
        const next: SideStyle = {
          color: controls.color.value,
          opacity: Number(controls.opacity.value),
          width: Number(controls.width.value),
        };
        // "Same for all" writes every side, which is the common case.
        if (uniformSides.checked) {
          sideStyles = sideStyles.map(() => ({ ...next }));
          showSideStyles();
        } else sideStyles[index] = next;
        refresh();
      };
      for (const control of [controls.color, controls.opacity, controls.width]) {
        control.addEventListener('change', apply);
      }
      sideRows.appendChild(row);
      return controls;
    });
    updateSideControlModes();
  };

  /**
   * Reflect "match interior" in the controls themselves.
   *
   * Matching means every side carries one colour, so "same for all" is implied
   * rather than optional, and the per-side swatches no longer decide anything.
   * Leaving them live would let the UI claim an edit the model would discard.
   */
  const updateSideControlModes = (): void => {
    const matched = matchInterior.checked;
    if (matched) uniformSides.checked = true;
    uniformSides.disabled = matched;
    for (const controls of sideControls) controls.color.disabled = matched;
  };

  /**
   * Drive every side's colour from the interior fill.
   *
   * Colour only. A band and an interior sharing a colour at different
   * opacities is an ordinary thing to want, so the opacity sliders stay the
   * visitor's.
   */
  const applyMatchInterior = (): void => {
    if (!matchInterior.checked) return;
    sideStyles = sideStyles.map((style) => ({ ...style, color: interiorColor.value }));
    showSideStyles();
  };

  const renderVertexRows = (): void => {
    vertexRows.replaceChildren();
    // A circle has no vertices, so it has no joins to set.
    document.querySelector<HTMLElement>(VERTEX_SECTION)!.hidden = vertexJoins.length === 0;

    joinControls = vertexJoins.map((join, index) => {
      const row = vertexTemplate.content.firstElementChild!.cloneNode(true) as HTMLElement;
      row.querySelector('[data-logo-vertex-label]')!.textContent = `Vertex ${index}`;
      const select = row.querySelector<HTMLSelectElement>('[data-logo-vertex-join]')!;
      select.value = join;
      select.addEventListener('change', () => {
        const next = select.value as JoinStyle;
        if (uniformJoins.checked) {
          vertexJoins = vertexJoins.map(() => next);
          showVertexJoins();
        } else vertexJoins[index] = next;
        refresh();
      });
      vertexRows.appendChild(row);
      return select;
    });
  };

  /** The vertex counterpart of `showSideStyles`. */
  const showVertexJoins = (): void => {
    joinControls.forEach((select, index) => {
      select.value = vertexJoins[index];
    });
  };

  /**
   * Whether the per-side and per-vertex values currently agree.
   *
   * Re-checking "same for all" over values that have drifted apart cannot
   * elect one row's value as the winner — there is no principled way to pick
   * which side wins — so it puts them all back to the defaults instead.
   */
  const sidesAgree = (): boolean =>
    sideStyles.every(
      (style) =>
        style.color === sideStyles[0].color &&
        style.opacity === sideStyles[0].opacity &&
        style.width === sideStyles[0].width,
    );

  const joinsAgree = (): boolean => vertexJoins.every((join) => join === vertexJoins[0]);

  /** Show the numbering diagram that matches the shape in play. */
  const showNumbering = (): void => {
    for (const diagram of document.querySelectorAll<HTMLElement>(NUMBERING)) {
      diagram.hidden = Number(diagram.dataset.logoNumbering) !== sides();
    }
  };

  const renderPipeline = (): void => {
    pipelineList.replaceChildren();
    stepCount.textContent = String(pipeline.length);

    pipeline.forEach((step, index) => {
      const item = document.createElement('li');
      item.className = 'flex items-center justify-between gap-3 py-1.5';
      item.dataset.logoStepRow = String(index);

      const summary = Object.entries(step.params)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, value]) => `${name} ${value}`)
        .join(', ');
      const label = document.createElement('span');
      label.textContent = `${index + 1}. ${findTransform(step.op)!.name}${summary === '' ? '' : ` — ${summary}`}`;
      item.appendChild(label);

      const remove = document.createElement('button');
      remove.className = 'text-ink-muted hover:text-clay';
      remove.dataset.logoRemoveStep = String(index);
      remove.setAttribute('aria-label', `Remove step ${index + 1}`);
      remove.textContent = '✕';
      remove.type = 'button';
      remove.addEventListener('click', () => {
        pipeline.splice(index, 1);
        renderPipeline();
        refresh();
      });
      item.appendChild(remove);
      pipelineList.appendChild(item);
    });
  };

  const renderParamForm = (spec: TransformSpec | null): void => {
    paramForm.replaceChildren();
    paramForm.hidden = spec === null;
    if (spec === null) return;

    const heading = document.createElement('p');
    heading.className = 'font-medium';
    heading.textContent = spec.name;
    paramForm.appendChild(heading);

    const addControl = (parent: HTMLElement, param: ParamSpec): void => {
      if (param.kind === 'enum') {
        const label = document.createElement('label');
        label.className = 'mt-3 flex items-center justify-between gap-3 text-sm';
        const caption = document.createElement('span');
        caption.textContent = param.label;
        label.appendChild(caption);
        const select = document.createElement('select');
        select.className = 'rounded border border-line bg-paper px-2 py-1 text-ink';
        select.dataset.logoParam = param.name;
        for (const option of param.options!) {
          const choice = document.createElement('option');
          choice.textContent = option;
          choice.value = option;
          select.appendChild(choice);
        }
        // Set after appending, not via each option's `selected`: the property
        // is only meaningful once the option is in the list.
        select.value = String(param.default);
        label.appendChild(select);
        parent.appendChild(label);
        return;
      }
      // The thresholds the catalog declares become the control's own limits.
      // That is what makes the form reject nonsense before anything is built,
      // and what the slider prints at either end of its track.
      const numeric = createNumericField({
        label: param.label,
        max: param.max!,
        min: param.min!,
        step: param.step!,
        value: Number(param.default),
      });
      numeric.element.classList.add('mt-3');
      numeric.input.dataset.logoParam = param.name;
      parent.appendChild(numeric.element);
    };

    for (const param of spec.params.filter((candidate) => candidate.required)) {
      addControl(paramForm, param);
    }
    const optional = spec.params.filter((candidate) => !candidate.required);
    if (optional.length > 0) {
      const details = document.createElement('details');
      details.dataset.logoOptional = '';
      const summary = document.createElement('summary');
      summary.className = 'mt-2 cursor-pointer text-sm text-ink-muted';
      summary.textContent = `Optional parameters (${optional.length})`;
      details.appendChild(summary);
      for (const param of optional) addControl(details, param);
      paramForm.appendChild(details);
    }

    const confirm = document.createElement('button');
    confirm.className = 'mt-3 rounded border border-line px-3 py-1.5 text-sm hover:text-clay';
    confirm.dataset.logoAddStep = '';
    confirm.textContent = 'Add step';
    confirm.type = 'button';
    confirm.addEventListener('click', () => {
      const params: Record<string, number | string> = {};
      for (const param of spec.params) {
        const field = paramForm.querySelector<HTMLInputElement | HTMLSelectElement>(
          `[data-logo-param="${param.name}"]`,
        )!;
        if (param.kind === 'enum') {
          params[param.name] = field.value;
          continue;
        }
        // Clamp rather than reject: the control already shows the range, and a
        // typed-in value outside it is a slip rather than a request.
        const value = Number(field.value);
        params[param.name] = Math.min(param.max!, Math.max(param.min!, value));
      }
      pipeline.push({ op: spec.id, params });
      renderParamForm(null);
      renderPipeline();
      refresh();
    });
    paramForm.appendChild(confirm);

    const cancel = document.createElement('button');
    cancel.className = 'mt-3 ml-2 rounded border border-line px-3 py-1.5 text-sm hover:text-clay';
    cancel.dataset.logoCancelStep = '';
    cancel.textContent = 'Cancel';
    cancel.type = 'button';
    cancel.addEventListener('click', () => renderParamForm(null));
    paramForm.appendChild(cancel);
  };

  /** Live character counts, so a limit is visible well before it bites. */
  const renderCounts = (): void => {
    for (const label of document.querySelectorAll<HTMLElement>('[data-logo-count]')) {
      const name = label.dataset.logoCount!;
      label.textContent = `${input(`logo-${name}`).value.length}/${COUNT_MAX[name]}`;
    }
  };

  const renderManifest = (): void => {
    manifest.replaceChildren();
    for (const path of packagePaths(slug.value || 'logo')) {
      const item = document.createElement('li');
      item.textContent = path;
      manifest.appendChild(item);
    }
  };

  /**
   * The dissolve toggle only matters when a shape operation can make adjacent
   * cells overlap and a translucent side would double-darken the seam.
   */
  const updateDissolve = (): void => {
    const hasShapeOp = pipeline.some((step) => findTransform(step.op)?.group === 'shape');
    const translucent = sideStyles.some((style) => style.opacity < 1);
    dissolveBand.disabled = !(hasShapeOp && translucent);
    if (dissolveBand.disabled) dissolveBand.checked = false;
  };

  const renderPreview = (result: GeometryResult<LogoGeometry>): void => {
    const context = preview.getContext('2d');
    // No 2D context means no preview; the rest of the widget still works.
    if (context === null) return;
    context.clearRect(0, 0, preview.width, preview.height);
    if (!result.ok) return;
    drawLogo(context, result.value, options(), {
      height: preview.height,
      width: preview.width,
    });
  };

  const refresh = (): void => {
    updateDissolve();
    renderCounts();
    renderManifest();
    const result = geometry();
    const parsed = parseDefinition(definition());
    renderPreview(result);

    if (!result.ok) {
      message.textContent = result.error;
      download.disabled = true;
      return;
    }
    if (!parsed.ok) {
      message.textContent = parsed.error;
      download.disabled = true;
      return;
    }
    message.textContent = '';
    download.disabled = false;
  };

  const showStep = (step: number): void => {
    currentStep = Math.min(STEP_COUNT, Math.max(1, step));
    for (const section of document.querySelectorAll<HTMLElement>('[data-logo-step]')) {
      section.hidden = Number(section.dataset.logoStep) !== currentStep;
    }
    for (const tab of document.querySelectorAll<HTMLElement>('[data-logo-tab]')) {
      tab.setAttribute('aria-current', String(Number(tab.dataset.logoTab) === currentStep));
    }
    // There is nothing past either end of the sequence, so the control that
    // would go there is taken away rather than left to do nothing when pressed.
    for (const nav of document.querySelectorAll<HTMLElement>('[data-logo-nav]')) {
      nav.hidden =
        nav.dataset.logoNav === 'next' ? currentStep === STEP_COUNT : currentStep === 1;
    }
  };

  // --- export --------------------------------------------------------------

  /**
   * Draw the logo at one size and hand back PNG bytes. This is the only part of
   * the export that needs a live canvas, which is why `buildPackage` takes it
   * as a parameter instead of reaching for one itself.
   */
  const rasterize = (shape: LogoGeometry, renderOptions: RenderOptions) =>
    async (size: RasterSize): Promise<Uint8Array> => {
      const canvas = document.createElement('canvas');
      canvas.height = size.height;
      canvas.width = size.width;
      const context = canvas.getContext('2d');
      if (context === null) throw new Error('This browser cannot draw to a canvas.');
      drawLogo(context, shape, renderOptions, size);
      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob((value) => resolve(value), 'image/png');
      });
      if (blob === null) throw new Error('The browser could not encode a PNG.');
      return new Uint8Array(await blob.arrayBuffer());
    };

  const save = (zip: Uint8Array, name: string): void => {
    const url = URL.createObjectURL(new Blob([zip], { type: 'application/zip' }));
    const anchor = document.createElement('a');
    anchor.download = name;
    anchor.href = url;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  download.addEventListener('click', async () => {
    const parsed = parseDefinition(definition());
    if (!parsed.ok) {
      message.textContent = parsed.error;
      return;
    }
    const result = geometry();
    if (!result.ok) {
      message.textContent = result.error;
      return;
    }
    message.textContent = 'Building the package…';
    download.disabled = true;
    const renderOptions = options();
    try {
      const zip = await buildPackage(
        result.value,
        renderOptions,
        rasterize(result.value, renderOptions),
        new Date(),
      );
      save(zip, `${parsed.value.slug}.zip`);
      message.textContent = `Downloaded ${parsed.value.slug}.zip`;
    } catch (error) {
      message.textContent = error instanceof Error ? error.message : 'Could not build the package.';
    }
    download.disabled = false;
  });

  // --- wiring --------------------------------------------------------------

  for (const button of document.querySelectorAll<HTMLElement>('[data-logo-op]')) {
    button.addEventListener('click', () => {
      if (pipeline.length >= MAX_PIPELINE_STEPS) {
        message.textContent = `A pipeline runs at most ${MAX_PIPELINE_STEPS} steps.`;
        return;
      }
      // Always found: these buttons are rendered from the catalog itself.
      renderParamForm(CATALOG.find((spec) => spec.id === button.dataset.logoOp)!);
    });
  }

  for (const nav of document.querySelectorAll<HTMLElement>('[data-logo-nav]')) {
    nav.addEventListener('click', () => {
      showStep(currentStep + (nav.dataset.logoNav === 'next' ? 1 : -1));
    });
  }

  for (const tab of document.querySelectorAll<HTMLElement>('[data-logo-tab]')) {
    tab.addEventListener('click', () => showStep(Number(tab.dataset.logoTab)));
  }

  sidesSelect.addEventListener('change', () => {
    syncLists();
    renderSideRows();
    renderVertexRows();
    showNumbering();
    refresh();
  });

  matchInterior.addEventListener('change', () => {
    updateSideControlModes();
    applyMatchInterior();
    refresh();
  });

  uniformSides.addEventListener('change', () => {
    if (!uniformSides.checked || sidesAgree()) return;
    sideStyles = sideStyles.map(() => ({ ...DEFAULT_SIDE_STYLE }));
    applyMatchInterior();
    showSideStyles();
    refresh();
  });

  uniformJoins.addEventListener('change', () => {
    if (!uniformJoins.checked || joinsAgree()) return;
    vertexJoins = vertexJoins.map(() => DEFAULT_JOIN);
    showVertexJoins();
    refresh();
  });

  // The interior colour is handled on its own, because "match interior" has to
  // follow it before anything is redrawn.
  interiorColor.addEventListener('change', () => {
    applyMatchInterior();
    refresh();
  });

  for (const field of [canvasColor, canvasOpacity, interiorOpacity]) {
    field.addEventListener('change', refresh);
  }
  curveResolution.addEventListener('change', refresh);
  dissolveBand.addEventListener('change', refresh);
  for (const field of [author, description]) field.addEventListener('input', refresh);
  slug.addEventListener('input', refresh);

  // The page's own numeric fields. Rows cloned from a template are wired as
  // they are built; `querySelectorAll` does not reach inside <template>.
  linkNumericFields(document);

  sidesSelect.value = String(DEFAULT_SIDES);
  syncLists();
  renderSideRows();
  renderVertexRows();
  renderPipeline();
  showNumbering();
  showStep(1);
  refresh();
}
