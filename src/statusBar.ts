import * as vscode from 'vscode';
import { AppState } from './state';
import { getDefaultSchemeForCurrent } from './uiHelpers';

export type StatusItems = {
	open: vscode.StatusBarItem;
	scheme: vscode.StatusBarItem;
	device: vscode.StatusBarItem;
	debug: vscode.StatusBarItem;
};

export const createStatusItems = (): StatusItems => {
	const open = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left);
	const scheme = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left);
	const device = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left);
	const debug = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left);

	open.command = 'support-for-xcode.openInXcode';
	scheme.command = 'support-for-xcode.pickScheme';
	device.command = 'support-for-xcode.pickDevice';
	debug.command = 'support-for-xcode.startDebug';
	debug.tooltip = 'Build/launch with current target/scheme/device';

	return { open, scheme, device, debug };
};

export const updateStatusItems = (items: StatusItems, state: AppState) => {
	const currentDefault = state.currentDefault;
	if (currentDefault) {
		const scheme = getDefaultSchemeForCurrent(state);
		const base = `$(device-desktop) Open ${currentDefault.relativePath} in Xcode`;
		items.open.text = scheme ? `${base} (${scheme})` : base;
		items.open.tooltip = scheme
			? `Open default target: ${currentDefault.relativePath}\nScheme: ${scheme}`
			: `Open default target: ${currentDefault.relativePath}`;
		items.open.show();
	} else {
		items.open.text = '$(device-desktop) Open in Xcode';
		items.open.hide();
	}

	if (currentDefault) {
		const scheme = getDefaultSchemeForCurrent(state);
		items.scheme.text = scheme ? `$(symbol-event) ${scheme}` : '$(symbol-event) Pick Scheme';
		items.scheme.tooltip = scheme
			? `Current scheme for ${currentDefault.relativePath}: ${scheme}\nClick to change`
			: `Pick a scheme for ${currentDefault.relativePath}`;
		items.scheme.show();
	} else {
		items.scheme.hide();
	}

	if (currentDefault) {
		const scheme = getDefaultSchemeForCurrent(state);
		const deviceId = scheme ? state.getDefaultDevice(currentDefault, scheme) : undefined;
		const cacheKey = scheme ? state.destKey(currentDefault, scheme) : undefined;
		const destinations = cacheKey ? state.destinationsCache.get(cacheKey) : undefined;
		const match = destinations?.find((d) => d.id === deviceId || d.name === deviceId);
		const displayName = match?.name ?? deviceId;

		if (scheme && deviceId) {
			items.device.text = `$(device-mobile) ${displayName}`;
			items.device.tooltip = `Device for ${scheme} on ${currentDefault.relativePath}\nClick to change`;
		} else {
			items.device.text = '$(device-mobile) Pick Device';
			items.device.tooltip = scheme
				? `Pick device for ${scheme} on ${currentDefault.relativePath}`
				: 'Pick device (set a scheme first)';
		}
		items.device.show();
	} else {
		items.device.hide();
	}

	const hasDebug =
		currentDefault &&
		!!getDefaultSchemeForCurrent(state) &&
		!!(getDefaultSchemeForCurrent(state) &&
			state.getDefaultDevice(currentDefault, getDefaultSchemeForCurrent(state)!));
	if (hasDebug) {
		items.debug.show();
	} else {
		items.debug.hide();
	}
};
