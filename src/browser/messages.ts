import {full,t} from './state.js'
import {label} from './labels.js'
import {conversationView} from '../conversationView.js'
import {matchConversation} from '../conversation.js'
import {demoLogs} from '../demo.js'

declare const DEMO_BUILD:boolean
export const showConversation=conversationView(full,matchConversation,t,label,DEMO_BUILD?demoLogs:null)
