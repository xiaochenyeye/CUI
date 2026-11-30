import { UINode, getWorldBounds } from '@gpu-ui/scene';
import type { UIEvent } from '@gpu-ui/scene';

export type ActivationInput = 'pointer' | 'keyboard' | 'programmatic';
export interface ActivationOptions {
  input: ActivationInput;
  timestamp?: number;
  point?: { x: number; y: number };
  pointerId?: number;
  key?: string;
}
export interface InteractionTrackerOptions {
  scopeId?: string;
  /** A clock in milliseconds; timestamps must be finite. Defaults to Date.now. */
  now?: () => number;
}
export interface SnapshotBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
/** Geometry metadata only: this is NOT a captured texture, display list, or GPU resource. */
export interface SourceSnapshot {
  readonly sourceId: string;
  readonly scopeId: string;
  readonly timestamp: number;
  readonly bounds: SnapshotBounds;
}
export interface TargetSnapshot {
  readonly targetId: string;
  readonly scopeId: string;
  readonly timestamp: number;
  readonly bounds: SnapshotBounds;
}
/** Issued by one tracker. Copying its fields does not create another valid activation. */
export interface ActivationRecord {
  readonly target: UINode;
  /** Nearest interactive owner of the original target. */
  readonly node: UINode;
  /** Nearest host between target and owner, or the owner itself. */
  readonly source: UINode;
  readonly input: ActivationInput;
  readonly scopeId: string;
  readonly timestamp: number;
  readonly point?: Readonly<{ x: number; y: number }>;
  readonly pointerId?: number;
  readonly key?: string;
}
/** Button/input integrations record BEFORE emit, so their own activate handlers can begin(). */
export interface ActivationEvent extends UIEvent {
  input?: ActivationInput;
  timestamp?: number;
  point?: { x: number; y: number };
  pointerId?: number;
  key?: string;
  activationRecord?: ActivationRecord;
}
export interface BeginOptions {
  /** Explicit source wins over activation and lastActivation; no automatic host resolution. */
  from?: UINode;
  activation?: ActivationRecord;
}
export type TransactionState = 'pending' | 'bound' | 'consumed' | 'cancelled';
export interface TransitionBinding {
  /** Live references may be detached/destroyed after begin; snapshots remain usable. */
  readonly source: UINode | undefined;
  readonly sourceSnapshot: SourceSnapshot | undefined;
  readonly target: UINode;
  readonly targetSnapshot: TargetSnapshot;
  readonly activation: ActivationRecord | undefined;
}

function finite(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${label} must be finite`);
  return value;
}
function input(value: unknown): ActivationInput {
  if (value !== 'pointer' && value !== 'keyboard' && value !== 'programmatic') {
    throw new Error('Activation input must be pointer, keyboard, or programmatic');
  }
  return value;
}
function boundsOf(node: UINode): SnapshotBounds {
  const b = getWorldBounds(node);
  const bounds = { x: finite(b.x, 'bounds.x'), y: finite(b.y, 'bounds.y'),
    width: finite(b.width, 'bounds.width'), height: finite(b.height, 'bounds.height') };
  if (bounds.width < 0 || bounds.height < 0) throw new Error('Bounds dimensions must be non-negative');
  return Object.freeze(bounds);
}
function inSubtree(node: UINode, root: UINode): boolean {
  for (let current: UINode | null = node; current; current = current.parent) {
    if (current === root) return true;
  }
  return false;
}
/** Targets can be premeasured while hidden. Sources must be effectively visible. */
function available(node: UINode, root: UINode, visible: boolean): boolean {
  if (!inSubtree(node, root)) return false;
  for (let current: UINode | null = node; current; current = current.parent) {
    if (current.destroyed || current.disabled) return false;
    if (visible && (current.eventBlocked || current.renderSuppressed || !current.visible || !Number.isFinite(current.opacity) || current.opacity <= 0)) return false;
  }
  return true;
}
function resolveActivation(target: UINode, root: UINode): { node: UINode; source: UINode } | undefined {
  if (!available(target, root, true)) return undefined;
  let host: UINode | undefined;
  for (let current: UINode | null = target; current; current = current.parent) {
    if (!host && current.transitionHost) host = current;
    // An inner interactive owner is a boundary: never steal its source for an outer card host.
    if (current.interactive) return { node: current, source: host ?? current };
    if (current === root) break;
  }
  return undefined;
}

const transactionToken = Symbol('TransitionTransaction');
interface TransactionContext {
  root: UINode;
  scopeId: string;
  now: () => number;
  onTerminal: (transaction: TransitionTransaction) => void;
}

/** A single-use geometry binding; no animation or visual snapshot capture happens here. */
export class TransitionTransaction {
  readonly source: UINode | undefined;
  readonly sourceSnapshot: SourceSnapshot | undefined;
  readonly activation: ActivationRecord | undefined;
  private currentState: TransactionState = 'pending';
  private binding: TransitionBinding | undefined;
  private readonly context: TransactionContext;

  /** @internal Create transactions with InteractionTracker.begin(). */
  constructor(token: symbol, context: TransactionContext, source: UINode | undefined,
    sourceSnapshot: SourceSnapshot | undefined, activation: ActivationRecord | undefined) {
    if (token !== transactionToken) throw new Error('Use InteractionTracker.begin() to create a transaction');
    this.context = context;
    this.source = source;
    this.sourceSnapshot = sourceSnapshot;
    this.activation = activation;
  }
  get state(): TransactionState { return this.currentState; }

  /** May replace a target before consumption. The target need not be interactive or visible. */
  bindTarget(node: UINode): this {
    if (this.currentState === 'consumed' || this.currentState === 'cancelled') {
      throw new Error(`Cannot bind target: transaction is ${this.currentState}`);
    }
    if (!available(node, this.context.root, false)) {
      throw new Error('Transition target must be live, enabled, and mounted in the same root');
    }
    const targetSnapshot: TargetSnapshot = Object.freeze({ targetId: node.id, scopeId: this.context.scopeId,
      timestamp: finite(this.context.now(), 'timestamp'), bounds: boundsOf(node) });
    this.binding = Object.freeze({ source: this.source, sourceSnapshot: this.sourceSnapshot,
      target: node, targetSnapshot, activation: this.activation });
    this.currentState = 'bound';
    return this;
  }

  /** Unbound/terminal transactions return undefined; a successful consume happens exactly once. */
  consume(): TransitionBinding | undefined {
    if (this.currentState !== 'bound' || !this.binding) return undefined;
    if (!available(this.binding.target, this.context.root, false)) {
      throw new Error('Transition target is no longer live and mounted in the same root');
    }
    const binding = this.binding;
    this.binding = undefined;
    this.currentState = 'consumed';
    this.context.onTerminal(this);
    return binding;
  }

  cancel(): boolean {
    if (this.currentState === 'consumed' || this.currentState === 'cancelled') return false;
    this.binding = undefined;
    this.currentState = 'cancelled';
    this.context.onTerminal(this);
    return true;
  }
}

export class InteractionTracker {
  readonly root: UINode;
  readonly scopeId: string;
  private readonly now: () => number;
  private readonly offActivate: () => void;
  private issued = new WeakSet<ActivationRecord>();
  private latest: ActivationRecord | undefined;
  private transactions = new Set<TransitionTransaction>();
  private disposed = false;

  constructor(root: UINode, options: InteractionTrackerOptions = {}) {
    if (root.destroyed) throw new Error('Cannot track a destroyed root');
    this.root = root;
    this.scopeId = options.scopeId ?? root.id;
    if (typeof this.scopeId !== 'string' || !this.scopeId.trim()) throw new Error('scopeId must be non-empty');
    this.now = options.now ?? Date.now;
    this.offActivate = root.on('activate', event => this.onActivate(event as ActivationEvent));
  }

  /** Only a currently eligible activation is returned. No fallback to an older click. */
  get lastActivation(): ActivationRecord | undefined {
    if (this.disposed || !this.latest || !this.valid(this.latest)) return undefined;
    return this.latest;
  }

  /** Invalid, disabled, hidden, destroyed, or foreign nodes do not overwrite the last activation. */
  record(target: UINode, options: ActivationOptions): ActivationRecord | undefined {
    this.assertAlive();
    const kind = input(options.input);
    const resolved = resolveActivation(target, this.root);
    if (!resolved) return undefined;
    const timestamp = finite(options.timestamp ?? this.now(), 'timestamp');
    const point = options.point === undefined ? undefined : Object.freeze({
      x: finite(options.point.x, 'point.x'), y: finite(options.point.y, 'point.y') });
    if (options.pointerId !== undefined) finite(options.pointerId, 'pointerId');
    if (options.key !== undefined && typeof options.key !== 'string') throw new Error('key must be a string');
    const record: ActivationRecord = Object.freeze({ target, ...resolved, input: kind,
      scopeId: this.scopeId, timestamp, ...(point ? { point } : {}),
      ...(options.pointerId !== undefined ? { pointerId: options.pointerId } : {}),
      ...(options.key !== undefined ? { key: options.key } : {}) });
    this.issued.add(record);
    this.latest = record;
    return record;
  }

  /** Explicit from > explicitly supplied authentic activation > current valid lastActivation. */
  begin(options: BeginOptions = {}): TransitionTransaction {
    this.assertAlive();
    if (options.activation !== undefined && !this.issued.has(options.activation)) {
      throw new Error('Activation record was not issued by this tracker');
    }
    let activation: ActivationRecord | undefined;
    let source: UINode | undefined;
    let timestamp: number | undefined;
    if (options.from !== undefined) {
      if (!available(options.from, this.root, true)) {
        throw new Error('Explicit source must be live, visible, enabled, and mounted in the same root');
      }
      source = options.from;
    } else if (options.activation !== undefined) {
      if (!this.valid(options.activation)) throw new Error('Activation source is no longer eligible');
      activation = options.activation;
      source = activation.source;
      timestamp = activation.timestamp;
    } else {
      activation = this.lastActivation;
      source = activation?.source;
      timestamp = activation?.timestamp;
    }
    const sourceSnapshot: SourceSnapshot | undefined = source === undefined ? undefined : Object.freeze({
      sourceId: source.id, scopeId: this.scopeId, timestamp: timestamp ?? finite(this.now(), 'timestamp'),
      bounds: boundsOf(source) });
    const transaction = new TransitionTransaction(transactionToken, { root: this.root, scopeId: this.scopeId,
      now: this.now, onTerminal: tx => { this.transactions.delete(tx); } }, source, sourceSnapshot, activation);
    this.transactions.add(transaction);
    return transaction;
  }

  /** Detaches root listener, invalidates records, and cancels all still-open transactions. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.offActivate();
    this.latest = undefined;
    this.issued = new WeakSet();
    for (const transaction of this.transactions) transaction.cancel();
    this.transactions.clear();
  }

  private assertAlive(): void {
    if (this.disposed) throw new Error('InteractionTracker is disposed');
    if (this.root.destroyed) throw new Error('InteractionTracker root is destroyed');
  }
  private valid(record: ActivationRecord): boolean {
    return this.issued.has(record) && record.node.interactive && available(record.node, this.root, true)
      && available(record.target, this.root, true) && inSubtree(record.target, record.node)
      && available(record.source, this.root, true) && inSubtree(record.source, record.node);
  }
  private onActivate(event: ActivationEvent): void {
    if (this.disposed || !(event.target instanceof UINode)) return;
    // A pre-recorded event is an identity token, not data to trust or to record again.
    if (event.activationRecord !== undefined) {
      const existing = event.activationRecord;
      if (this.issued.has(existing) && existing.target === event.target && this.valid(existing)) return;
      // A foreign/forged/mismatched token must not silently become an authentic record.
      return;
    }
    const record = this.record(event.target, { input: event.input ?? 'programmatic',
      timestamp: event.timestamp, point: event.point, pointerId: event.pointerId, key: event.key });
    if (record) event.activationRecord = record;
  }
}
