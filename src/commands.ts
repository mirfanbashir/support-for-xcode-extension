import * as path from 'path';
import * as vscode from 'vscode';
import { AppState } from './state';
import { log, outputChannel } from './logger';
import { pickItem, pickTarget, getDefaultSchemeForCurrent } from './uiHelpers';
import { resolveSchemes, resolveDestinations, computeAppPath, readBundleIdForApp } from './xcodebuild';
import { ensureBooted, installAndLaunch } from './simulator';
import { Target } from './types';

const openTarget = async (target: Target) => {
	const { spawn } = await import('child_process');
	const child = spawn('xed', [target.fullPath], { detached: true, stdio: 'ignore' });
	child.unref();
	log(`support-for-xcode: xed launch -> ${target.relativePath}`);
};

const ensureDefaultTarget = async (state: AppState): Promise<Target | undefined> => {
	const resolved = await state.resolveDefaultTarget();
	return resolved;
};

export const registerCommands = (context: vscode.ExtensionContext, state: AppState, refreshUI: () => void) => {
	const pickSchemeForTarget = async (target: Target) => {
		let schemes = state.targetSchemes.get(target.fullPath);
		if (!schemes || schemes.length === 0) {
			schemes = await resolveSchemes(target, state);
		}
		if (!schemes || schemes.length === 0) {
			log(`support-for-xcode: no schemes available for ${target.relativePath}`);
			return;
		}
		const current = state.getDefaultScheme(target);
		const picked = await pickItem(
			schemes.map((scheme) => ({ label: scheme, picked: scheme === current })),
			`Select scheme for ${target.relativePath}`
		);
		if (picked?.label) {
			await state.setDefaultScheme(target, picked.label);
			await resolveDestinations(target, picked.label, state);
			await state.setDefaultDevice(target, picked.label, undefined);
			refreshUI();
		} else {
			log('support-for-xcode: scheme selection canceled');
		}
	};

	const pickScheme = async () => {
		if (state.currentTargets.length === 0) {
			log('support-for-xcode: no targets to pick scheme from');
			return;
		}
		let target = await ensureDefaultTarget(state);
		if (!target) {
			target = await pickTarget(state.currentTargets, 'Select a target to choose a scheme for');
			if (!target) {
				log('support-for-xcode: scheme target selection canceled');
				return;
			}
			await state.setDefaultTarget(target);
			refreshUI();
		}
		await pickSchemeForTarget(target);
		refreshUI();
	};

	const pickDevice = async () => {
		if (state.currentTargets.length === 0) {
			log('support-for-xcode: no targets to pick device for');
			return;
		}
		let target = await ensureDefaultTarget(state);
		if (!target) {
			target = await pickTarget(state.currentTargets, 'Select a target to pick a device for');
			if (!target) {
				log('support-for-xcode: device target selection canceled');
				return;
			}
			await state.setDefaultTarget(target);
			refreshUI();
		}
		let scheme = state.getDefaultScheme(target);
		if (!scheme) {
			await pickSchemeForTarget(target);
			scheme = state.getDefaultScheme(target);
			if (!scheme) {
				log('support-for-xcode: set a scheme first');
				return;
			}
		}

		let destinations = state.destinationsCache.get(state.destKey(target, scheme));
		if (!destinations) {
			destinations = await resolveDestinations(target, scheme, state);
		}
		if (!destinations || destinations.length === 0) {
			log(`support-for-xcode: no destinations available for ${scheme}`);
			return;
		}

		const currentDevice = state.getDefaultDevice(target, scheme);
		const picked = await vscode.window.showQuickPick(
			destinations.map((d) => ({
				label: d.name ?? '(unnamed)',
				description: d.platform,
				detail: [d.variant, d.arch, d.id].filter(Boolean).join(' • '),
				picked: currentDevice ? currentDevice === (d.id ?? d.name ?? '') : false,
				deviceId: d.id ?? d.name ?? '',
			})),
			{ placeHolder: `Select device for ${scheme}` }
		);
		if (picked?.deviceId) {
			await state.setDefaultDevice(target, scheme, picked.deviceId);
			refreshUI();
		} else {
			log('support-for-xcode: device selection canceled');
		}
	};

	const openInXcode = async () => {
		if (state.currentTargets.length === 0) {
			log('support-for-xcode: no targets to open');
			return;
		}
		if (state.currentTargets.length === 1) {
			await openTarget(state.currentTargets[0]);
			return;
		}
		const defaultTarget = await ensureDefaultTarget(state);
		if (defaultTarget) {
			await openTarget(defaultTarget);
			return;
		}
		const picked = await pickTarget(state.currentTargets, 'Select a target to open in Xcode');
		if (picked) {
			await state.setDefaultTarget(picked);
			refreshUI();
			await openTarget(picked);
		} else {
			log('support-for-xcode: quick pick canceled');
		}
	};

	const selectDefaultTarget = async () => {
		if (state.currentTargets.length === 0) {
			log('support-for-xcode: no targets to select');
			return;
		}
		const picked = await pickTarget(state.currentTargets, 'Select a default target to open in Xcode');
		if (picked) {
			await state.setDefaultTarget(picked);
			refreshUI();
			await openTarget(picked);
		} else {
			log('support-for-xcode: default selection canceled');
		}
	};

	const resetDefaultTarget = async () => {
		await state.setDefaultTarget(undefined);
		refreshUI();
	};

	const pickTargetCommand = async () => {
		if (state.currentTargets.length === 0) {
			log('support-for-xcode: no targets to pick');
			return;
		}
		const picked = await pickTarget(state.currentTargets, 'Select a target to open in Xcode');
		if (picked) {
			await state.setDefaultTarget(picked);
			refreshUI();
			await openTarget(picked);
		} else {
			log('support-for-xcode: quick pick canceled');
		}
	};

	const startDebug = async () => {
		const target = await ensureDefaultTarget(state);
		if (!target) {
			log('support-for-xcode: set a default target first');
			return;
		}
		const scheme = state.getDefaultScheme(target);
		if (!scheme) {
			log('support-for-xcode: set a scheme first');
			return;
		}
		const deviceId = state.getDefaultDevice(target, scheme);
		if (!deviceId) {
			log('support-for-xcode: set a device first');
			return;
		}

		const flag = target.type === 'xcworkspace' ? '-workspace' : '-project';
		const args = [
			flag,
			target.fullPath,
			'-scheme',
			scheme,
			'-configuration',
			'Debug',
			'-derivedDataPath',
			path.join(path.dirname(target.fullPath), 'DerivedData'),
			'-destination',
			`id=${deviceId}`,
			'build',
		];

		const cacheKey = state.destKey(target, scheme);
		const dests = state.destinationsCache.get(cacheKey);
		const destLabel = dests?.find((d) => d.id === deviceId || d.name === deviceId);
		const destDisplay = destLabel
			? `${destLabel.platform ?? 'device'} ${destLabel.name ?? destLabel.id ?? ''}`.trim()
			: deviceId;

		log(`support-for-xcode: debug run start (${scheme}, ${destDisplay})`);
		const { spawn } = await import('child_process');
		const child = spawn('xcodebuild', args, { cwd: path.dirname(target.fullPath) });
		child.stdout?.on('data', (d) => outputChannel.append(d.toString()));
		child.stderr?.on('data', (d) => outputChannel.append(d.toString()));
		child.on('close', async (code) => {
			if (code === 0) {
				log('support-for-xcode: debug run finished successfully');
				const platformPref =
					destLabel?.platform?.toLowerCase().includes('simulator')
						? 'simulator'
						: destLabel?.platform?.toLowerCase().includes('mac')
							? 'maccatalyst'
							: 'device';
				const appPath = await computeAppPath(target, scheme, state, platformPref);
				if (appPath) {
					log(`support-for-xcode: last built app -> ${appPath}`);
					if (destLabel?.platform?.toLowerCase().includes('simulator')) {
						const bundleId = await readBundleIdForApp(appPath, state);
						if (!bundleId) {
							log('support-for-xcode: cannot install/launch — bundle id not found');
						} else {
							try {
								await ensureBooted(deviceId);
								await installAndLaunch(deviceId, appPath, bundleId);
							} catch (e) {
								log(`support-for-xcode: simulator install/launch error: ${String(e)}`);
							}
						}
					} else {
						log('support-for-xcode: destination is a device; skipping simulator install/launch');
					}
				}
			} else {
				log(`support-for-xcode: debug run exited with code ${code}`);
			}
		});
		child.on('error', (err) => log(`support-for-xcode: debug run failed to start: ${err.message}`));
	};

	context.subscriptions.push(
		vscode.commands.registerCommand('support-for-xcode.openInXcode', openInXcode),
		vscode.commands.registerCommand('support-for-xcode.selectDefaultTarget', selectDefaultTarget),
		vscode.commands.registerCommand('support-for-xcode.resetDefaultTarget', resetDefaultTarget),
		vscode.commands.registerCommand('support-for-xcode.pickScheme', pickScheme),
		vscode.commands.registerCommand('support-for-xcode.startDebug', startDebug),
		vscode.commands.registerCommand('support-for-xcode.pickDevice', pickDevice),
		vscode.commands.registerCommand('support-for-xcode.pickTarget', pickTargetCommand)
	);
};
