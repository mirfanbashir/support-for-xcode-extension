import * as vscode from 'vscode';
import { AppState } from './state';
import { Target } from './types';

export const pickTarget = async (targets: Target[], placeHolder: string) => {
	const picked = await vscode.window.showQuickPick(
		targets.map((t) => ({
			label: t.relativePath,
			description: t.workspaceFolder,
			detail: `.${t.type}`,
			target: t,
		})),
		{ placeHolder }
	);
	return picked?.target;
};

export const pickItem = async (items: { label: string; picked?: boolean }[], placeHolder: string) => {
	return vscode.window.showQuickPick(items, { placeHolder });
};

export const getDefaultSchemeForCurrent = (state: AppState): string | undefined => {
	return state.currentDefault ? state.getDefaultScheme(state.currentDefault) : undefined;
};
