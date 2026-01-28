import * as vscode from 'vscode';

const channel = vscode.window.createOutputChannel('Support for Xcode');

export const log = (message: string) => {
	const timestamp = new Date().toISOString();
	channel.appendLine(`[${timestamp}] ${message}`);
};

export const outputChannel = channel;
