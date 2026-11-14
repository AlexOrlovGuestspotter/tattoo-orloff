import {notFound} from 'next/navigation';
import {requireChatGPTUser,isStudioOwner} from '../../chatgpt-auth';
import Flash from '../../flash-client';

export default async function FlashStudioPage(){
  const user=await requireChatGPTUser('/flash/studio');
  if(!isStudioOwner(user))notFound();
  return <Flash studio/>;
}
