type StageProps={kind:'flash'|'custom';status:string;paid?:boolean;hasProof?:boolean;hasSelected?:boolean;hasSlots?:boolean;moving?:boolean};
export function clientStage({kind,status,paid,hasProof,hasSelected,hasSlots,moving}:StageProps):[string,string]|undefined{
  if(moving)return ["Arranging a new time",hasSlots?"Alex has offered new times. Choose an option below and confirm the reschedule. The terms of your current booking are shown next to the dates.":"Your rescheduling request has been sent to Alex. He will check the terms and offer new times here."];
  if(kind==='flash'){
    if(status==='offered')return ["Alex has offered appointment times",paid?"Alex is ready to do your tattoo and has offered times. Choose an option below and confirm your booking. Your confirmed payment carries over.":"Alex is ready to do your tattoo and has sent the price and times. Choose an option below, review the terms and attach a deposit screenshot. Alex will confirm your booking after checking the payment."];
    if(status==='review')return ["Payment under review",hasSelected?"You chose a time and submitted a payment screenshot. Alex will check your deposit and confirm the booking. You do not need to send the screenshot again.":"Your screenshot was sent to Alex. After checking the deposit, he will offer appointment times. The result will appear here and in your conversation."];
    const stages:Record<string,[string,string]>={
      submitted:["Alex has your request","Alex will review your chosen design, size and placement, estimate the appointment duration and send the price and available times. No payment is needed yet."],
      priced:["Alex has sent a price offer","Alex reviewed your request and is ready to do the tattoo. Check the price and terms below. After you submit a deposit screenshot and Alex checks it, he will offer appointment dates."],
      proof_retry:["A new payment screenshot is needed","Alex could not confirm the deposit from the previous screenshot. Read his message below and attach updated proof of the payment you already sent."],
      ready:["Finding appointment dates","Your deposit is confirmed. Alex will find available times and send options here. Message him below if you would like to clarify your availability."],
      dates:["Finding an appointment date","Alex has your request and is finding available times. Options will appear here so you can choose one."],
      expired:["Offer expired","The previous options can no longer be confirmed. Request new dates below. Alex will check availability and send a new offer."],
      booked:["Appointment booked","Alex confirmed your booking. Your date, time and studio address are below. Read the preparation instructions and message Alex if your plans change."],
      completed:["Appointment completed","Thank you for your trust. If you have any questions after your appointment, message Alex in this project."],
      frozen:["Project paused","Work on this project is paused. Read Alex's latest message and request to resume when you are ready."],
      closed:["Project closed","This request is no longer active. Your project history is saved below. You can submit a new request for another tattoo."],
    };
    return stages[status];
  }
  if(status==='offered')return hasProof?["Design payment under review","You accepted the offer and submitted a screenshot. Alex will check the payment and begin designing. The result will appear here."]:["Alex is ready to develop your design","Alex reviewed your idea and offered a design fee and deadline. Review the terms below. If they work for you, accept the offer and attach a payment screenshot."];
  if(status==='ready')return ["Design approved — choose a time",hasSlots?"You approved the design, and Alex sent appointment options. Choose a date below and confirm your booking. If none work, request other dates.":"You approved the design. Next, arrange your appointment time. Alex will send options to this project."];
  const stages:Record<string,[string,string]>={
    submitted:["Alex has your request","Alex will review your idea and reply within 14 days. If he takes on the project, he will send a design fee and timeline. No payment is needed yet."],
    questions:["Alex needs a few details","Read Alex's question and reply in the conversation below. This will help him assess your idea and suggest the next step."],
    queued:["Alex is working on your first design","Your design payment is confirmed. Alex will create your design by the agreed deadline and show it here. You can then approve it or request changes."],
    revision:["Alex is revising your design","Your revision requests have been received. Alex will prepare an updated design by the agreed deadline. The new version will appear here for review and approval."],
    review:["Your new design is ready to view","Alex sent a design version. View it below and compare it with earlier versions. Approve the latest version or request changes if revisions are available. The available actions are below the design."],
    extra_requested:["Discussing additional revisions","Your additional round request was sent to Alex. He will review it and confirm the terms and timeline before continuing."],
    booked:["Appointment booked","Your appointment time is confirmed. The date, time and studio address are below. Read the preparation instructions and message Alex if your plans change."],
    offer_expired:["Offer expired","This offer can no longer be accepted. Message Alex below to arrange new terms and dates."],
    frozen:["Project paused","Work on this project is paused. Read Alex's latest message and contact him when you are ready to continue."],
    completed:["Appointment completed","Thank you for your trust. If you have any questions after your appointment, message Alex in this project."],
    closed:["Project closed","This request is no longer active. Your project history is saved below."],
    declined:["Alex responded to your request","Alex cannot take on this project. His response and explanation are saved in the conversation below."],
  };
  return stages[status];
}
export function ClientStage(props:StageProps){
  const stage=clientStage(props);
  return stage?<section className="client-stage note" aria-label={"What's happening with your project"}><h2>{stage[0]}</h2><p>{stage[1]}</p></section>:null;
}
