import * as vscode from 'vscode';
import { AppState } from './state';
import { log } from './logger';
import { scanTargets } from './discovery';
import { resolveDestinations, resolveSchemes } from './xcodebuild';
import { createStatusItems, updateStatusItems } from './statusBar';
import { registerCommands } from './commands';

export const activateExtension = (context: vscode.ExtensionContext) => {
	console.log('support-for-xcode: activate called');

	if (process.platform !== 'darwin') {
		console.log('support-for-xcode: disabled (non-macOS platform)');
		return;
	}

	const state = new AppState(context);
	const statusItems = createStatusItems();
	statusItems.open.text = '$(device-desktop) Open in Xcode';
	statusItems.scheme.text = '$(symbol-event) Scheme';
	statusItems.device.text = '$(device-mobile) Device';
	statusItems.debug.text = '$(debug-alt) Debug';
	Object.values(statusItems).forEach((i) => context.subscriptions.push(i));

	const refreshUI = () => updateStatusItems(statusItems, state);

	const refreshTargets = async () => {
		await scanTargets(state);
		const resolvedDefault = await state.resolveDefaultTarget();
		if (resolvedDefault) {
			resolveSchemes(resolvedDefault, state).catch((err) =>
				log(`support-for-xcode: scheme resolution error for ${resolvedDefault.relativePath}: ${String(err)}`)
			);
			const scheme = state.getDefaultScheme(resolvedDefault);
			if (scheme) {
				resolveDestinations(resolvedDefault, scheme, state).catch((err) =>
					log(`support-for-xcode: destination resolution error for ${resolvedDefault.relativePath}: ${String(err)}`)
				);
			}
		}
		refreshUI();
	};

	let refreshHandle: NodeJS.Timeout | undefined;
	const scheduleRefresh = () => {
		if (refreshHandle) clearTimeout(refreshHandle);
		log('support-for-xcode: scheduling refresh');
		refreshHandle = setTimeout(() => {
			refreshHandle = undefined;
			refreshTargets().catch((err) => {
				log('support-for-xcode: scan error');
				console.error(err);
			});
		}, 250);
	};

	registerCommands(context, state, refreshUI);

	const watchers = [
		{ label: 'pbxproj', glob: '**/*.xcodeproj/project.pbxproj' },
		{ label: 'xcworkspacedata', glob: '**/*.xcworkspace/contents.xcworkspacedata' },
	].map((item) => ({ ...item, watcher: vscode.workspace.createFileSystemWatcher(item.glob) }));

	for (const { label, watcher, glob } of watchers) {
		watcher.onDidCreate((uri) => {
			log(`support-for-xcode: file created (${label} / ${glob}): ${uri.fsPath}`);
			scheduleRefresh();
		}, undefined, context.subscriptions);
		watcher.onDidChange((uri) => {
			log(`support-for-xcode: file changed (${label} / ${glob}): ${uri.fsPath}`);
			scheduleRefresh();
		}, undefined, context.subscriptions);
		watcher.onDidDelete((uri) => {
			log(`support-for-xcode: file deleted (${label} / ${glob}): ${uri.fsPath}`);
			scheduleRefresh();
		}, undefined, context.subscriptions);
		context.subscriptions.push(watcher);
	}

	scheduleRefresh();
};
