import Studio from './studio';
import {chatGPTSignOutPath} from './chatgpt-auth';
export default function Home(){return <Studio signOutPath={chatGPTSignOutPath('/')}/>}
