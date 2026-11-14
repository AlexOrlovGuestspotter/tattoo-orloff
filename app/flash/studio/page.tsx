import {notFound,redirect} from 'next/navigation';
import {requireChatGPTUser,isStudioOwner} from '../../chatgpt-auth';

export default async function FlashStudioPage({searchParams}:{searchParams:Promise<{booking?:string}>}){
  const {booking}=await searchParams;
  const oldPath='/flash/studio'+(booking?'?booking='+encodeURIComponent(booking):'');
  const user=await requireChatGPTUser(oldPath);
  if(!isStudioOwner(user))notFound();
  redirect('/?studio=1'+(booking?'&flash='+encodeURIComponent(booking):''));
}
