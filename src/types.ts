import * as vscode from 'vscode';

export type TargetType = 'xcodeproj' | 'xcworkspace';

export type Target = {
	workspaceFolder: string;
	workspaceUri: vscode.Uri;
	relativePath: string;
	type: TargetType;
	fullPath: string;
};

export type Destination = {
	name?: string;
	platform?: string;
	id?: string;
	arch?: string;
	variant?: string;
};

export type PlatformPreference = 'simulator' | 'device' | 'maccatalyst' | 'any';
