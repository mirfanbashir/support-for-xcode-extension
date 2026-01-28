import * as path from 'path';
import * as vscode from 'vscode';
import { AppState } from './state';
import { Target } from './types';
import { log } from './logger';

const ignoreGlobs = [
	'**/.git/**',
	'**/DerivedData/**',
	'**/build/**',
	'**/SourcePackages/**',
	'**/Pods/**',
	'**/.build/**',
	'**/Carthage/**',
];
const excludePattern = ignoreGlobs.length === 1 ? ignoreGlobs[0] : `{${ignoreGlobs.join(',')}}`;

const patterns: Array<{
	type: Target['type'];
	glob: string;
	toTargetPath: (uri: vscode.Uri) => string;
}> = [
	{
		type: 'xcodeproj',
		glob: '**/*.xcodeproj/project.pbxproj',
		toTargetPath: (uri) => path.dirname(uri.fsPath),
	},
	{
		type: 'xcworkspace',
		glob: '**/*.xcworkspace/contents.xcworkspacedata',
		toTargetPath: (uri) => path.dirname(uri.fsPath),
	},
];

export const scanTargets = async (state: AppState) => {
	const workspaceFolders = vscode.workspace.workspaceFolders;
	if (!workspaceFolders || workspaceFolders.length === 0) {
		log('support-for-xcode: no workspace folders to scan');
		state.setTargets([]);
		return;
	}

	const allTargets: Target[] = [];
	for (const folder of workspaceFolders) {
		log(`support-for-xcode: scanning folder "${folder.name}" at ${folder.uri.fsPath}`);
		for (const pattern of patterns) {
			const matches = await vscode.workspace.findFiles(
				new vscode.RelativePattern(folder, pattern.glob),
				excludePattern
			);

			log(
				`support-for-xcode: found ${matches.length} match(es) for ${pattern.glob} in folder "${folder.name}"`
			);

			for (const uri of matches) {
				const targetPath = pattern.toTargetPath(uri);
				const relativePath = path.relative(folder.uri.fsPath, targetPath) || path.basename(targetPath);

				const normalized = targetPath.split(path.sep).join('/');
				const xprojCount = normalized.split('/').filter((seg) => seg.endsWith('.xcodeproj')).length;
				const xcwsCount = normalized.split('/').filter((seg) => seg.endsWith('.xcworkspace')).length;
				const skip =
					(pattern.type === 'xcodeproj' && (xprojCount > 1 || xcwsCount > 0)) ||
					(pattern.type === 'xcworkspace' && (xcwsCount > 1 || xprojCount > 0));

				if (skip) {
					log(
						`support-for-xcode: skipping nested ${pattern.type} at ${relativePath} (xprojCount=${xprojCount}, xcwsCount=${xcwsCount})`
					);
					continue;
				}

				allTargets.push({
					workspaceFolder: folder.name,
					workspaceUri: folder.uri,
					relativePath,
					type: pattern.type,
					fullPath: targetPath,
				});
				log(
					`support-for-xcode: added target [${pattern.type}] ${folder.name}/${relativePath} (from ${uri.fsPath})`
				);
			}
		}
	}

	const sorted = allTargets.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
	state.setTargets(sorted);

	if (sorted.length === 0) {
		log('support-for-xcode: no Xcode targets found');
	} else {
		log(`support-for-xcode: found ${sorted.length} Xcode target(s):`);
		for (const target of sorted) {
			log(` - [${target.type}] ${target.workspaceFolder}/${target.relativePath}`);
		}
	}
};
