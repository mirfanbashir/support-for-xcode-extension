import * as path from 'path';
import * as fs from 'fs/promises';
import { execFile } from 'child_process';
import { Destination, PlatformPreference, Target } from './types';
import { AppState } from './state';
import { log } from './logger';

const parseSettingsFallback = (text: string): Record<string, string> => {
	const settings: Record<string, string> = {};
	for (const line of text.split(/\r?\n/)) {
		const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.+)\s*$/);
		if (m) settings[m[1]] = m[2];
	}
	return settings;
};

const readBundleId = async (appPath: string, state: AppState): Promise<string | undefined> => {
	if (state.bundleIdCache.has(appPath)) return state.bundleIdCache.get(appPath);
	const plistPath = path.join(appPath, 'Info.plist');
	return new Promise((resolve) => {
		execFile('/usr/libexec/PlistBuddy', ['-c', 'Print:CFBundleIdentifier', plistPath], (err, stdout) => {
			if (err) {
				log(`support-for-xcode: failed to read bundle id at ${plistPath}: ${err.message}`);
				return resolve(undefined);
			}
			const bundleId = stdout.trim();
			state.bundleIdCache.set(appPath, bundleId);
			log(`support-for-xcode: bundle id -> ${bundleId}`);
			resolve(bundleId);
		});
	});
};

export const resolveSchemes = async (target: Target, state: AppState): Promise<string[]> => {
	const flag = target.type === 'xcworkspace' ? '-workspace' : '-project';
	return new Promise<string[]>((resolve) => {
		execFile('xcodebuild', ['-list', '-json', flag, target.fullPath], { timeout: 15000 }, (err, stdout, stderr) => {
			if (err) {
				log(`support-for-xcode: xcodebuild -list failed for ${target.relativePath}: ${err.message}`);
				if (stderr) log(`support-for-xcode: stderr: ${stderr.trim()}`);
				state.targetSchemes.set(target.fullPath, []);
				return resolve([]);
			}
			try {
				const parsed = JSON.parse(stdout);
				const schemes: string[] =
					parsed?.project?.schemes ?? parsed?.workspace?.schemes ?? parsed?.schemes ?? [];
				state.targetSchemes.set(target.fullPath, schemes);
				log(
					`support-for-xcode: schemes for ${target.relativePath}: ${schemes.length ? schemes.join(', ') : '(none found)'}`
				);
				return resolve(schemes);
			} catch {
				state.targetSchemes.set(target.fullPath, []);
				log(`support-for-xcode: failed to parse xcodebuild output for ${target.relativePath}`);
				return resolve([]);
			}
		});
	});
};

export const resolveDestinations = async (
	target: Target,
	scheme: string,
	state: AppState
): Promise<Destination[]> => {
	const flag = target.type === 'xcworkspace' ? '-workspace' : '-project';
	const cacheKey = state.destKey(target, scheme);
	const parseFallback = (text: string): Destination[] => {
		const lines = text.split(/\r?\n/);
		const results: Destination[] = [];
		for (const line of lines) {
			const trimmed = line.trim();
			if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) continue;
			const body = trimmed.slice(1, -1);
			const dest: Destination = {};
			const regex = /(\w+)\s*:\s*([^,]+)/g;
			let match;
			while ((match = regex.exec(body)) !== null) {
				const key = match[1];
				const rawVal = match[2].trim();
				dest[key as keyof Destination] = rawVal;
			}
			if (Object.keys(dest).length > 0) results.push(dest);
		}
		return results;
	};

	return new Promise<Destination[]>((resolve) => {
		execFile(
			'xcodebuild',
			['-showdestinations', '-json', '-scheme', scheme, flag, target.fullPath],
			{ timeout: 20000 },
			(err, stdout, stderr) => {
				if (err) {
					log(
						`support-for-xcode: xcodebuild -showdestinations failed for ${target.relativePath} (scheme ${scheme}): ${err.message}`
					);
					if (stderr) log(`support-for-xcode: stderr: ${stderr.trim()}`);
				}
				let parsed: Destination[] | undefined;
				try {
					const json = JSON.parse(stdout);
					parsed = json?.destinations ?? [];
				} catch {
					parsed = undefined;
				}
				if (!parsed || parsed.length === 0) {
					parsed = parseFallback(stdout);
				}
				state.destinationsCache.set(cacheKey, parsed);
				if (parsed.length === 0) {
					log(`support-for-xcode: no destinations for ${target.relativePath} (scheme ${scheme})`);
				} else {
					log(
						`support-for-xcode: destinations for ${target.relativePath} (scheme ${scheme}): ${parsed
							.map((d) => [d.platform, d.variant, d.arch, d.name].filter(Boolean).join(' / '))
							.join('; ')}`
					);
				}
				resolve(parsed);
			}
		);
	});
};

export const computeAppPath = async (
	target: Target,
	scheme: string,
	state: AppState,
	preferredPlatform: PlatformPreference = 'any'
): Promise<string | undefined> => {
	const cacheKey = state.appCacheKey(target, scheme, preferredPlatform);
	if (state.appPathCache.has(cacheKey)) return state.appPathCache.get(cacheKey);

	const flag = target.type === 'xcworkspace' ? '-workspace' : '-project';
	const derivedDataPath = path.join(path.dirname(target.fullPath), 'DerivedData');

	const findFirstApp = async (starts: string[]): Promise<string | undefined> => {
		const queue: Array<{ dir: string; depth: number }> = starts.map((dir) => ({ dir, depth: 0 }));
		const seen = new Set<string>();
		while (queue.length) {
			const { dir, depth } = queue.shift()!;
			if (seen.has(dir)) continue;
			seen.add(dir);
			if (depth > 5) continue;
			let entries;
			try {
				entries = await fs.readdir(dir, { withFileTypes: true });
			} catch {
				continue;
			}
			for (const entry of entries) {
				const full = path.join(dir, entry.name);
				if (entry.isDirectory() && entry.name.toLowerCase().endsWith('.app')) return full;
				if (entry.isDirectory()) queue.push({ dir: full, depth: depth + 1 });
			}
		}
		return undefined;
	};

	return new Promise<string | undefined>((resolve) => {
		execFile(
			'xcodebuild',
			['-showBuildSettings', '-json', '-scheme', scheme, flag, target.fullPath, '-derivedDataPath', derivedDataPath],
			{ timeout: 20000 },
			(err, stdout, stderr) => {
				let buildDir: string | undefined;
				let wrapperName: string | undefined;
				let fullProductName: string | undefined;

				if (err && stderr) {
					log(`support-for-xcode: xcodebuild -showBuildSettings failed: ${stderr.trim()}`);
				}

				let parsed = false;
				try {
					const data = JSON.parse(stdout);
					const settings =
						Array.isArray(data) && data.length > 0 && data[0].buildSettings
							? data[0].buildSettings
							: data?.buildSettings;
					if (settings) {
						buildDir = settings.CONFIGURATION_BUILD_DIR;
						wrapperName = settings.WRAPPER_NAME || settings.EXECUTABLE_FOLDER_PATH;
						fullProductName = settings.FULL_PRODUCT_NAME || settings.WRAPPER_NAME;
						parsed = true;
					}
				} catch {
					// ignore
				}

				if (!parsed) {
					const settings = parseSettingsFallback(stdout);
					buildDir = settings.CONFIGURATION_BUILD_DIR;
					wrapperName = settings.WRAPPER_NAME || settings.EXECUTABLE_FOLDER_PATH;
					fullProductName = settings.FULL_PRODUCT_NAME || settings.WRAPPER_NAME;
				}

				const appName = wrapperName || fullProductName;
				const candidateRoots: string[] = [];

				const isDesired = (dir?: string) => {
					if (!dir) return false;
					const lower = dir.toLowerCase();
					if (preferredPlatform === 'simulator') return lower.includes('iphonesimulator');
					if (preferredPlatform === 'device') return lower.includes('iphoneos');
					if (preferredPlatform === 'maccatalyst') return lower.includes('maccatalyst');
					return true;
				};
				const addRoot = (dir?: string) => {
					if (!dir) return;
					if (!candidateRoots.includes(dir)) candidateRoots.push(dir);
				};

				if (buildDir && isDesired(buildDir)) addRoot(buildDir);
				if (preferredPlatform === 'simulator') {
					addRoot(path.join(derivedDataPath, 'Build', 'Products', 'Debug-iphonesimulator'));
					addRoot(path.join(derivedDataPath, 'Build', 'Products', 'Release-iphonesimulator'));
				} else if (preferredPlatform === 'device') {
					addRoot(path.join(derivedDataPath, 'Build', 'Products', 'Debug-iphoneos'));
					addRoot(path.join(derivedDataPath, 'Build', 'Products', 'Release-iphoneos'));
				} else if (preferredPlatform === 'maccatalyst') {
					addRoot(path.join(derivedDataPath, 'Build', 'Products', 'Debug-maccatalyst'));
					addRoot(path.join(derivedDataPath, 'Build', 'Products', 'Release-maccatalyst'));
				}
				if (buildDir && !isDesired(buildDir)) addRoot(buildDir);
				addRoot(path.join(derivedDataPath, 'Build', 'Products', 'Debug'));
				addRoot(path.join(derivedDataPath, 'Build', 'Products'));

				const tryKnownPaths = async (): Promise<string | undefined> => {
					if (!appName) return undefined;
					for (const root of candidateRoots) {
						const possible = path.join(root, appName);
						try {
							const stat = await fs.stat(possible);
							if (stat.isDirectory()) return possible;
						} catch {
							continue;
						}
					}
					return undefined;
				};

				const findApp = async (): Promise<string | undefined> => {
					const direct = await tryKnownPaths();
					if (direct) return direct;
					return findFirstApp(candidateRoots);
				};

				findApp()
					.then((appPath) => {
						if (appPath) {
							state.appPathCache.set(cacheKey, appPath);
							log(`support-for-xcode: built app path -> ${appPath}`);
							readBundleId(appPath, state).catch((err) =>
								log(`support-for-xcode: bundle id read error for ${appPath}: ${String(err)}`)
							);
						} else {
							log(`support-for-xcode: could not determine .app path for ${target.relativePath} (scheme ${scheme})`);
						}
						resolve(appPath);
					})
					.catch(() => {
						log(`support-for-xcode: could not determine .app path for ${target.relativePath} (scheme ${scheme})`);
						resolve(undefined);
					});
			}
		);
	});
};

export const readBundleIdForApp = readBundleId;
