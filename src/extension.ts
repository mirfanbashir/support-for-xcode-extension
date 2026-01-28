import * as vscode from 'vscode';
import { activateExtension } from './activation';

export function activate(context: vscode.ExtensionContext) {
	activateExtension(context);
}

export function deactivate() {}
