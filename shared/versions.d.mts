import type { Scene } from "../src/model";
export function versionScene(input:unknown):Scene;
export function copyVersionScene(input:unknown,assets:Map<string,string>,makeId:()=>string):Scene;
export type SavedVersion = {id:string;title:string;created:number;sourceUpdated:number;author:string;objectCount:number;imageCount:number};
