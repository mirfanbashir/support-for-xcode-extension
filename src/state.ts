import * as vscode from 'vscode';
import { Destination, PlatformPreference, Target } from './types';
import { log } from './logger';

const DEFAULT_TARGET_KEY = 'support-for-xcode.defaultTarget';
const DEFAULT_SCHEME_PREFIX = 'support-for-xcode.defaultScheme:';
const DEFAULT_DEVICE_PREFIX = 'support-for-xcode.defaultDevice:';

const schemeKey = (target: Target) => `${DEFAULT_SCHEME_PREFIX}${target.fullPath}`;
const deviceKey = (target: Target, scheme: string) => `${DEFAULT_DEVICE_PREFIX}${target.fullPath}::${scheme}`;

export class AppState {
	constructor(private readonly context: vscode.ExtensionContext) {}

	currentTargets: Target[] = [];
	currentDefault?: Target;
	targetSchemes = new Map<string, string[]>(); // fullPath -> schemes
	destinationsCache = new Map<string, Destination[]>(); // target+scheme -> destinations
	appPathCache = new Map<string, string>(); // target+scheme+platform -> .app path
	bundleIdCache = new Map<string, string>(); // app path -> bundle id

	setTargets(targets: Target[]) {
		this.currentTargets = targets;
	}

	async setDefaultTarget(target: Target | undefined) {
		if (target) {
			await this.context.workspaceState.update(DEFAULT_TARGET_KEY, target.fullPath);
			log(`support-for-xcode: default set to ${target.relativePath}`);
			this.currentDefault = target;
		} else {
			await this.context.workspaceState.update(DEFAULT_TARGET_KEY, undefined);
			log('support-for-xcode: default cleared');
			this.currentDefault = undefined;
		}
	}

	async resolveDefaultTarget(): Promise<Target | undefined> {
		const stored = this.context.workspaceState.get<string>(DEFAULT_TARGET_KEY);
		if (!stored) return undefined;
		const found = this.currentTargets.find((t) => t.fullPath === stored);
		if (!found) {
			await this.setDefaultTarget(undefined);
			return undefined;
		}
		this.currentDefault = found;
		return found;
	}

	getDefaultScheme(target: Target): string | undefined {
		return this.context.workspaceState.get<string>(schemeKey(target));
	}

	async setDefaultScheme(target: Target, scheme: string | undefined) {
		await this.context.workspaceState.update(schemeKey(target), scheme);
		if (scheme) {
			log(`support-for-xcode: default scheme for ${target.relativePath} set to "${scheme}"`);
		} else {
			log(`support-for-xcode: default scheme for ${target.relativePath} cleared`);
		}
	}

	getDefaultDevice(target: Target, scheme: string): string | undefined {
		return this.context.workspaceState.get<string>(deviceKey(target, scheme));
	}

	async setDefaultDevice(target: Target, scheme: string, device: string | undefined) {
		await this.context.workspaceState.update(deviceKey(target, scheme), device);
		if (device) {
			log(`support-for-xcode: default device for ${scheme} set to "${device}"`);
		} else {
			log(`support-for-xcode: default device for ${scheme} cleared`);
		}
	}

	destKey(target: Target, scheme: string) {
		return `${target.fullPath}::${scheme}`;
	}

	appCacheKey(target: Target, scheme: string, preferred: PlatformPreference) {
		return `${target.fullPath}::${scheme}::${preferred}`;
	}
}
