import type {Session,Source} from '../types.js'

export interface Selection {source:Source|'auto'; path?:string; session?:string; days:number|null}
export interface Adapter {
  source:Source
  discover(options:Selection,warnings:string[]):Promise<Map<string,string>>
  parse(id:string,path:string,files:Map<string,string>,ids:Map<string,string>):Promise<Session>
}
