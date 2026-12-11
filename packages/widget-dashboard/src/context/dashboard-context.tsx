import fastDeepEqual from 'fast-deep-equal/es6/index.js';
import type { ReactNode } from 'react';
import { debounce, useEvent } from '@wordpress/compose';
import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from '@wordpress/element';
import type {
	ResolveWidgetModule,
	WidgetType,
} from '@wordpress/widget-primitives';
import { canonicalizeLayout } from '../utils/canonicalize-layout';
import { DEFAULT_GRID } from '../utils/default-grid';
import { enforceLayoutPolicy } from '../utils/enforce-layout-policy';
import { normalizeGridSettings } from '../utils/normalize-grid-settings';
import {
	resolveDashboardColumns,
	resolveDashboardMinColumnWidth,
} from '../utils/resolve-dashboard-column-count/resolve-dashboard-column-count';
import { DEFAULT_ROW_HEIGHT } from '../utils/row-height-presets';
import { createPendingActionsMap } from '../utils/pending-actions-map';
import type { PendingActionsMap } from '../utils/pending-actions-map';
import { createRuntimeActionsMap } from '../utils/runtime-actions-map';
import type { RuntimeActionsMap } from '../utils/runtime-actions-map';
import { useDashboardPolicy } from '../components/dashboard-policy';
import { WIDGET_DASHBOARD_COLUMN_STEPS } from '../types';
import type {
	CanPerformDashboardOperation,
	WidgetGridSettings,
	DashboardWidget,
} from '../types';

/*
 * Validates the host's column policy and hands it to the surface: the
 * `@wordpress/grid` surface measures its own width and resolves the count.
 * The default steps only apply when the host set no count and no floor.
 */
function resolveGridSettings(
	settings: WidgetGridSettings
): WidgetGridSettings {
	const normalized = normalizeGridSettings( settings, DEFAULT_ROW_HEIGHT );
	const minColumnWidth = resolveDashboardMinColumnWidth(
		normalized.minColumnWidth
	);
	const columns = resolveDashboardColumns(
		normalized.columns,
		minColumnWidth
	);

	return {
		...normalized,
		columns:
			columns === undefined && minColumnWidth === undefined
				? WIDGET_DASHBOARD_COLUMN_STEPS
				: columns,
		minColumnWidth,
	};
}

const DEFAULT_RESOLVE_WIDGET_MODULE: ResolveWidgetModule = ( moduleId ) =>
	import( /* webpackIgnore: true */ /* @vite-ignore */ moduleId );

/**
 * Inline widget-instance edits stage live, then publish once the user pauses.
 * A single global timer, so editing several widgets settles into one save.
 */
const AUTO_SAVE_DELAY_MS = 5000;

/**
 * Identifies a subset of attributes on a single widget instance so commits
 * and reverts can stay isolated from unrelated staged edits.
 */
export interface ScopedAttributeKeys {
	uuid: string;
	attributes: string[];
}

/**
 * Copies only the specified `(uuid, attributeKey)` entries from `source`
 * onto `target`, leaving every other widget and attribute untouched.
 *
 * @param target Base layout receiving the scoped attribute values.
 * @param source Layout providing the scoped attribute values.
 * @param scopes Map of widget UUID to the attribute keys to copy.
 */
function applyScopedAttributes(
	target: DashboardWidget[],
	source: DashboardWidget[],
	scopes: Map< string, Set< string > >
): DashboardWidget[] {
	if ( scopes.size === 0 ) {
		return target;
	}

	return target.map( ( widget ) => {
		const keys = scopes.get( widget.uuid );
		if ( ! keys || keys.size === 0 ) {
			return widget;
		}
		const sourceWidget = source.find(
			( candidate ) => candidate.uuid === widget.uuid
		);
		if ( ! sourceWidget ) {
			return widget;
		}

		const nextAttributes: Record< string, unknown > = {
			...( widget.attributes as Record< string, unknown > | undefined ),
		};
		const sourceAttributes = ( sourceWidget.attributes ?? {} ) as Record<
			string,
			unknown
		>;

		for ( const key of keys ) {
			if ( key in sourceAttributes ) {
				nextAttributes[ key ] = sourceAttributes[ key ];
			} else {
				delete nextAttributes[ key ];
			}
		}

		return {
			...widget,
			attributes: nextAttributes,
		};
	} );
}

/**
 * Adds a `(uuid, attributes)` scope into a mutable accumulator map.
 *
 * @param target Map of widget UUID to attribute key sets.
 * @param scope  Scope to merge in.
 */
function addScopeToMap(
	target: Map< string, Set< string > >,
	scope: ScopedAttributeKeys
): void {
	if ( scope.attributes.length === 0 ) {
		return;
	}
	let keys = target.get( scope.uuid );
	if ( ! keys ) {
		keys = new Set();
		target.set( scope.uuid, keys );
	}
	for ( const key of scope.attributes ) {
		keys.add( key );
	}
}

/**
 * Rich state distributed to every compound component inside `WidgetDashboard`.
 * Internal — compounds reach the full state via `useDashboardInternalContext()`.
 *
 * `layout`/`onLayoutChange` here operate on the staging layer, not the
 * committed props. Mutations from compound children stay in staging until
 * `commit` publishes them on the consumer.
 */
interface InternalDashboardContextValue {
	widgetTypes: WidgetType[];
	isResolvingWidgetTypes: boolean;
	layout: DashboardWidget[];
	committedLayout: DashboardWidget[];
	onLayoutChange: ( layout: DashboardWidget[] ) => void;
	onLayoutReset?: () => void;
	gridSettings: WidgetGridSettings;

	/**
	 * Publishes the staged layout when it differs from the committed
	 * prop. By default also exits edit mode; pass `{ exitEditMode: false }`
	 * for inline auto-saves that keep the current mode.
	 */
	commit: ( options?: CommitOptions ) => void;

	/**
	 * Reverts the staged layout and exits edit mode.
	 */
	cancel: () => void;

	/**
	 * Publishes only the given widget's specified attribute keys from staging
	 * onto the committed layout, leaving other staged edits (e.g. an open
	 * settings drawer or pending inline auto-save) untouched.
	 */
	commitScopedAttributes: ( scope: ScopedAttributeKeys ) => void;

	/**
	 * Reverts only the given widget's specified attribute keys in staging
	 * back to their committed values, leaving other staged edits untouched.
	 */
	revertScopedAttributes: ( scope: ScopedAttributeKeys ) => void;

	/**
	 * Debounced auto-save for inline widget-instance edits. Controls call it
	 * after staging a change; a single global timer publishes once the edits
	 * settle. Pass `scope` so only the edited inline attributes are published
	 * and unrelated drawer drafts remain uncommitted.
	 */
	scheduleAutoSave: ( scope?: ScopedAttributeKeys ) => void;

	/**
	 * Publishes any pending auto-save immediately. Called when leaving the
	 * inline surface (opening the drawer, entering customize) so staged inline
	 * edits do not commingle with the drawer's explicit-save flow.
	 */
	flushAutoSave: () => void;

	hasUncommittedChanges: boolean;
	editMode: boolean;
	onEditChange?: ( next: boolean ) => void;
	resolveWidgetModule: ResolveWidgetModule;

	/**
	 * Resolved policy. Every compound asks here, never the policy provider,
	 * so further policy sources compose at this single point.
	 */
	canPerform: CanPerformDashboardOperation;

	/**
	 * The actions each mounted instance declares at runtime.
	 */
	runtimeActions: RuntimeActionsMap;

	/**
	 * The callback actions of each instance still settling.
	 */
	pendingActions: PendingActionsMap;
}

const ALLOW_EVERY_OPERATION: CanPerformDashboardOperation = () => true;

interface CommitOptions {
	exitEditMode?: boolean;
}

const Context = createContext< InternalDashboardContextValue | null >( null );

/**
 * Compound-internal hook — exposes the full provider state.
 * Not part of the public API; lives in the same module
 * so compound components can reach the state directly.
 */
export function useDashboardInternalContext(): InternalDashboardContextValue {
	const ctx = useContext( Context );
	if ( ! ctx ) {
		throw new Error(
			'Dashboard compound used outside a WidgetDashboard subtree.'
		);
	}
	return ctx;
}

interface ProviderProps {
	widgetTypes: WidgetType[];
	isResolvingWidgetTypes?: boolean;
	layout: DashboardWidget[];

	/**
	 * Fired on commit when the staged layout differs from `layout`.
	 */
	onLayoutChange: ( layout: DashboardWidget[] ) => void;

	/**
	 * Optional reset action surfaced by the bundled `Actions`.
	 */
	onLayoutReset?: () => void;

	editMode?: boolean;
	onEditChange?: ( next: boolean ) => void;

	/**
	 * Overrides the default `import()` resolution of
	 * `WidgetType.renderModule`.
	 */
	resolveWidgetModule?: ResolveWidgetModule;

	gridSettings?: WidgetGridSettings;

	children: ReactNode;
}

/**
 * Provider for the dashboard's staging layer. Owns the staging copy of
 * `layout`; `commit` publishes it when it differs from the committed
 * prop, `cancel` reverts it.
 *
 * Staging re-syncs from the committed prop on prop change. In-flight
 * edits are dropped silently when an external update (cross-tab commit,
 * reset, websocket push) lands. Consumers that cannot tolerate this
 * loss should mediate the prop updates before forwarding them here.
 *
 * @param {ProviderProps} props Component props.
 */
export function WidgetDashboardProvider( {
	widgetTypes,
	isResolvingWidgetTypes = false,
	layout: committedLayout,
	onLayoutChange,
	onLayoutReset,
	editMode = false,
	onEditChange,
	resolveWidgetModule = DEFAULT_RESOLVE_WIDGET_MODULE,
	gridSettings: committedGridSettings = DEFAULT_GRID,
	children,
}: ProviderProps ): React.ReactNode {
	const [ stagingLayout, setStagingLayout ] =
		useState< DashboardWidget[] >( committedLayout );
	const [ runtimeActions ] = useState( createRuntimeActionsMap );
	const [ pendingActions ] = useState( createPendingActionsMap );

	const policy = useDashboardPolicy();

	// Normalized once, so every surface reads a boolean: an `undefined`
	// answer denies everywhere instead of hiding the controls while the grid
	// still lets the tile drag and resize.
	const canPerform = useMemo< CanPerformDashboardOperation >(
		() =>
			policy
				? ( request ) => !! policy( request )
				: ALLOW_EVERY_OPERATION,
		[ policy ]
	);

	// Every mutation stages through here, diffed against the current
	// staging so every change the policy denies is re-asserted before it
	// lands: what the interface hides, the staging layer rejects. Without
	// a policy there is nothing to enforce, and staging stays byte-equal
	// to what the trigger wrote.
	const stageLayout = useCallback(
		( next: DashboardWidget[] ) => {
			setStagingLayout( ( previous ) =>
				canPerform === ALLOW_EVERY_OPERATION
					? next
					: enforceLayoutPolicy( {
							previous,
							next,
							canPerform,
							widgetTypes,
						} )
			);
		},
		[ canPerform, widgetTypes ]
	);

	// Tracks our own scoped publishes so when the parent echoes the new
	// committed layout back, we keep unrelated staged edits (such as an
	// open settings drawer draft or pending inline edits) intact.
	const lastScopedPublishRef = useRef< DashboardWidget[] | null >( null );
	const pendingAutoSaveKeysRef = useRef< Map< string, Set< string > > >(
		new Map()
	);
	const pendingUnscopedAutoSaveRef = useRef( false );

	// External change in `layout` (consumer-side reset, cross-tab sync,
	// websocket push, etc.) drops any in-flight staging edits without
	// surfacing a warning. See the provider JSDoc for the trade-off.
	useEffect( () => {
		const expected = lastScopedPublishRef.current;
		if ( expected ) {
			lastScopedPublishRef.current = null;
			if (
				fastDeepEqual( canonicalizeLayout( committedLayout ), expected )
			) {
				return;
			}
		}
		setStagingLayout( committedLayout );
	}, [ committedLayout ] );

	const gridSettings = useMemo(
		() => resolveGridSettings( committedGridSettings ),
		[ committedGridSettings ]
	);

	const hasLayoutChanges = useMemo(
		() =>
			! fastDeepEqual(
				canonicalizeLayout( committedLayout ),
				canonicalizeLayout( stagingLayout )
			),
		[ committedLayout, stagingLayout ]
	);

	const hasUncommittedChanges = hasLayoutChanges;

	const commit = useCallback(
		( options?: CommitOptions ) => {
			if ( hasLayoutChanges ) {
				onLayoutChange( canonicalizeLayout( stagingLayout ) );
			}

			if ( options?.exitEditMode !== false ) {
				onEditChange?.( false );
			}
		},
		[ hasLayoutChanges, onLayoutChange, stagingLayout, onEditChange ]
	);

	const publishScopedMap = useCallback(
		( scopes: Map< string, Set< string > > ) => {
			if ( scopes.size === 0 ) {
				return;
			}
			const canonicalCommitted = canonicalizeLayout( committedLayout );
			const canonicalNext = canonicalizeLayout(
				applyScopedAttributes( committedLayout, stagingLayout, scopes )
			);
			if ( ! fastDeepEqual( canonicalCommitted, canonicalNext ) ) {
				lastScopedPublishRef.current = canonicalNext;
				onLayoutChange( canonicalNext );
			}
		},
		[ committedLayout, stagingLayout, onLayoutChange ]
	);

	const commitScopedAttributes = useCallback(
		( scope: ScopedAttributeKeys ) => {
			const scopes = new Map< string, Set< string > >();
			addScopeToMap( scopes, scope );
			publishScopedMap( scopes );
		},
		[ publishScopedMap ]
	);

	const revertScopedAttributes = useCallback(
		( scope: ScopedAttributeKeys ) => {
			const scopes = new Map< string, Set< string > >();
			addScopeToMap( scopes, scope );
			if ( scopes.size === 0 ) {
				return;
			}
			setStagingLayout( ( previous ) =>
				applyScopedAttributes( previous, committedLayout, scopes )
			);
		},
		[ committedLayout ]
	);

	// Auto-save for inline edits.
	// A single debounced timer publishes through `useEvent`, so it always
	// reads the latest `commit` / `publishScopedMap` (and so the current
	// staging) without resetting on staging re-renders.
	const publishAutoSave = useEvent( () => {
		const hadUnscoped = pendingUnscopedAutoSaveRef.current;
		const scopedKeys = pendingAutoSaveKeysRef.current;
		pendingUnscopedAutoSaveRef.current = false;
		pendingAutoSaveKeysRef.current = new Map();

		if ( hadUnscoped ) {
			commit( { exitEditMode: false } );
			return;
		}
		if ( scopedKeys.size > 0 ) {
			publishScopedMap( scopedKeys );
		}
	} );

	const debouncedAutoSave = useMemo(
		() => debounce( publishAutoSave, AUTO_SAVE_DELAY_MS ),
		[ publishAutoSave ]
	);

	const scheduleAutoSave = useCallback(
		( scope?: ScopedAttributeKeys ) => {
			if ( scope ) {
				addScopeToMap( pendingAutoSaveKeysRef.current, scope );
			} else {
				pendingUnscopedAutoSaveRef.current = true;
			}
			debouncedAutoSave();
		},
		[ debouncedAutoSave ]
	);

	const flushAutoSave = useCallback(
		() => debouncedAutoSave.flush(),
		[ debouncedAutoSave ]
	);

	// Entering customize flushes any pending inline save first, so it does not
	// commingle with the layout edit flow.
	useEffect( () => {
		if ( ! editMode ) {
			return;
		}

		debouncedAutoSave.flush();
	}, [ editMode, debouncedAutoSave ] );

	// Flush, not cancel, on unmount: an edit still inside the debounce window
	// must persist when the user navigates away from the dashboard.
	useEffect( () => () => debouncedAutoSave.flush(), [ debouncedAutoSave ] );

	const cancel = useCallback( () => {
		setStagingLayout( committedLayout );
		onEditChange?.( false );
	}, [ committedLayout, onEditChange ] );

	useEffect( () => {
		if (
			stagingLayout.length === 0 &&
			canPerform( { operation: 'customize' } )
		) {
			onEditChange?.( true );
		}

		// Only react to the layout count flipping to zero; firing on every
		// onEditChange identity change would also reopen edit mode after the
		// user explicitly closed it on a non-empty layout.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [ stagingLayout.length === 0 ] );

	const value = useMemo< InternalDashboardContextValue >(
		() => ( {
			widgetTypes,
			isResolvingWidgetTypes,
			layout: stagingLayout,
			committedLayout,
			onLayoutChange: stageLayout,
			onLayoutReset,
			gridSettings,
			commit,
			cancel,
			commitScopedAttributes,
			revertScopedAttributes,
			scheduleAutoSave,
			flushAutoSave,
			hasUncommittedChanges,
			editMode,
			onEditChange,
			resolveWidgetModule,
			canPerform,
			runtimeActions,
			pendingActions,
		} ),
		[
			widgetTypes,
			isResolvingWidgetTypes,
			stagingLayout,
			committedLayout,
			stageLayout,
			onLayoutReset,
			gridSettings,
			commit,
			cancel,
			commitScopedAttributes,
			revertScopedAttributes,
			scheduleAutoSave,
			flushAutoSave,
			hasUncommittedChanges,
			editMode,
			onEditChange,
			resolveWidgetModule,
			canPerform,
			runtimeActions,
			pendingActions,
		]
	);

	return <Context.Provider value={ value }>{ children }</Context.Provider>;
}
