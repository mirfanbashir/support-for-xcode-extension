import { execFile } from 'child_process';
import { log } from './logger';

export const ensureBooted = async (udid: string): Promise<void> => {
	return new Promise<void>((resolve) => {
		execFile('xcrun', ['simctl', 'bootstatus', udid, '-b'], { timeout: 20000 }, (err) => {
			if (!err) return resolve();
			log(`support-for-xcode: booting simulator ${udid}`);
			execFile('xcrun', ['simctl', 'boot', udid], { timeout: 20000 }, () => resolve());
		});
	});
};

export const installAndLaunch = async (udid: string, appPath: string, bundleId: string) => {
	await new Promise<void>((resolve, reject) => {
		execFile('xcrun', ['simctl', 'install', udid, appPath], { timeout: 20000 }, (err, _stdout, stderr) => {
			if (err) {
				log(`support-for-xcode: simctl install failed: ${stderr || err.message}`);
				return reject(err);
			}
			log('support-for-xcode: simctl install succeeded');
			resolve();
		});
	});

	await new Promise<void>((resolve, reject) => {
		execFile('xcrun', ['simctl', 'launch', udid, bundleId], { timeout: 20000 }, (err, _stdout, stderr) => {
			if (err) {
				log(`support-for-xcode: simctl launch failed: ${stderr || err.message}`);
				return reject(err);
			}
			log('support-for-xcode: simctl launch succeeded');
			resolve();
		});
	});

	try {
		execFile('open', ['-a', 'Simulator']);
	} catch (e) {
		log(`support-for-xcode: failed to focus Simulator: ${String(e)}`);
	}
};
