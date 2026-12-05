import mongoose from "mongoose";
import {randomUUID} from "node:crypto";
import Broadcast from "../models/Broadcast.js";
import BroadcastRecipient from "../models/BroadcastRecipient.js";
import Notification from "../models/Notification.js";
import Enrollment from "../models/Enrollment.js";
import User from "../models/User.js";
import Staff from "../models/Staff.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import {resolveStudentScopedRecipients} from "./notificationRecipientResolver.js";
const MAX_RECIPIENTS=10000, CHUNK_SIZE=500;
export async function resolveBroadcastAudience({tenantId,audience}){
 let enrollments=[];
 const needsStudentScope=audience.roles.includes("student")||audience.roles.includes("parent");
 if(needsStudentScope){
  if(audience.scope==="selected") enrollments=await Enrollment.find({tenantId,studentId:{$in:audience.studentIds||[]},status:"active"}).select("_id studentId").limit(MAX_RECIPIENTS+1).lean();
  else {const filter={tenantId,status:"active"};if(audience.scope!=="school")filter.academicYearId=audience.academicYearId;if(["class","section"].includes(audience.scope))filter.classId=audience.classId;if(audience.scope==="section")filter.sectionId=audience.sectionId;enrollments=await Enrollment.find(filter).select("_id studentId").limit(MAX_RECIPIENTS+1).lean();}
  if(enrollments.length>MAX_RECIPIENTS)throw Object.assign(new Error("Audience exceeds the 10,000-recipient safety limit"),{statusCode:400});
 }
 const recipients=new Map();
 if(audience.roles.includes("student")||audience.roles.includes("parent")){const found=await resolveStudentScopedRecipients({tenantId,enrollmentIds:enrollments.map(x=>x._id)});for(const r of found)if(audience.roles.includes(r.recipientRole))recipients.set(String(r.recipientUserId),r);}
 const staffRoles=["school_admin","principal","teacher","accountant","librarian","transport_manager"];
 if(audience.roles.includes("teacher")){
  let teacherIds=null;
  if(["class","section"].includes(audience.scope)){
   const assignmentFilter={tenantId,status:"active",academicYearId:audience.academicYearId,classId:audience.classId};
   if(audience.scope==="section")assignmentFilter.$or=[{sectionId:null},{sectionId:audience.sectionId}];
   const assignments=await TeacherAssignment.find(assignmentFilter).select("teacherId").limit(MAX_RECIPIENTS+1).lean();
   teacherIds=[...new Set(assignments.map(x=>String(x.teacherId)))];
  }
  const filter={tenantId,role:"teacher",status:"active",...(teacherIds?{_id:{$in:teacherIds}}:{})};
  const teachers=await User.find(filter).select("_id").limit(MAX_RECIPIENTS+1).lean();
  if(teachers.length>MAX_RECIPIENTS)throw Object.assign(new Error("Teacher audience exceeds the safety limit"),{statusCode:400});
  for(const t of teachers)recipients.set(String(t._id),{recipientUserId:t._id,recipientRole:"teacher",relatedStudentIds:[]});
 }
 if(audience.scope==="school"){
  for(const role of staffRoles.filter(role=>role!=="teacher"&&audience.roles.includes(role))){
   let users=await User.find({tenantId,role,status:"active"}).select("_id").limit(MAX_RECIPIENTS+1).lean();
   if(["accountant","librarian","transport_manager"].includes(role)){
    const activeIds=await Staff.find({tenantId,userId:{$in:users.map(x=>x._id)},employmentStatus:{$in:["active","on_leave"]}}).distinct("userId");
    const allowed=new Set(activeIds.map(String));users=users.filter(x=>allowed.has(String(x._id)));
   }
   if(users.length>MAX_RECIPIENTS)throw Object.assign(new Error("Staff audience exceeds the safety limit"),{statusCode:400});
   for(const user of users)recipients.set(String(user._id),{recipientUserId:user._id,recipientRole:role,relatedStudentIds:[]});
  }
 }
 if(recipients.size>MAX_RECIPIENTS)throw Object.assign(new Error("Audience exceeds the 10,000-recipient safety limit"),{statusCode:400});
 return [...recipients.values()];
}
export async function previewBroadcastAudience(args){const recipients=await resolveBroadcastAudience(args);return{total:recipients.length,byRole:recipients.reduce((a,r)=>({...a,[r.recipientRole]:(a[r.recipientRole]||0)+1}),{}),exclusions:{inactiveAccountsAndRelationships:"Excluded by active enrollment, guardian-link and user checks"}};}
export async function dispatchBroadcast({tenantId,broadcastId,actorUserId=null}){
 const session=await mongoose.startSession();let broadcast;
 try{await session.withTransaction(async()=>{
  broadcast=await Broadcast.findOne({_id:broadcastId,tenantId,status:"dispatching"}).session(session);
  if(!broadcast){
   const existing=await Broadcast.findOne({_id:broadcastId,tenantId,status:{$in:["draft","scheduled"]}}).select("createdBy scheduledAt").session(session).lean();
   if(!existing||(existing.scheduledAt&&existing.scheduledAt>new Date()))throw Object.assign(new Error("Broadcast is not eligible for dispatch"),{code:"BROADCAST_CONFLICT"});
   broadcast=await Broadcast.findOneAndUpdate({_id:broadcastId,tenantId,status:{$in:["draft","scheduled"]}},{$set:{status:"dispatching",dispatchedAt:new Date(),dispatchToken:randomUUID()},$push:{auditTrail:{action:"dispatched",actorUserId:actorUserId||existing.createdBy}}},{new:true,session,runValidators:true});
   if(!broadcast)throw Object.assign(new Error("Broadcast changed; retry"),{code:"BROADCAST_CONFLICT"});
  }
  if(!broadcast.snapshotAt){const recipients=await resolveBroadcastAudience({tenantId,audience:broadcast.audience});if(recipients.length)await BroadcastRecipient.insertMany(recipients.map(r=>({tenantId,broadcastId,recipientUserId:r.recipientUserId,recipientRole:r.recipientRole,relatedStudentIds:r.relatedStudentIds||[]})),{session,ordered:false});broadcast.recipientCount=recipients.length;broadcast.snapshotAt=new Date();await broadcast.save({session});}
 });}finally{await session.endSession();}
 let queued=0;
 while(true){const batch=await BroadcastRecipient.find({tenantId,broadcastId,status:"pending"}).sort({_id:1}).limit(CHUNK_SIZE).lean();if(!batch.length)break;
  await Notification.bulkWrite(batch.map(r=>({updateOne:{filter:{tenantId,recipientUserId:r.recipientUserId,eventKey:`broadcast:${broadcastId}:${r.recipientUserId}`},update:{$setOnInsert:{tenantId,recipientUserId:r.recipientUserId,recipientRole:r.recipientRole,relatedStudentIds:r.relatedStudentIds,eventType:"broadcast_published",sourceType:"Broadcast",sourceId:broadcastId,eventKey:`broadcast:${broadcastId}:${r.recipientUserId}`,title:broadcast.title,body:broadcast.body,link:"/portal?tab=notifications",deliveryStatus:"pending",attempts:0,nextAttemptAt:new Date(),readAt:null}},upsert:true}})),{ordered:false});
  await BroadcastRecipient.updateMany({_id:{$in:batch.map(r=>r._id)},tenantId,status:"pending"},{$set:{status:"queued"}});queued+=batch.length;
 }
 const pending=await BroadcastRecipient.countDocuments({tenantId,broadcastId,status:"pending"});
 const counts=await BroadcastRecipient.aggregate([{$match:{tenantId:new mongoose.Types.ObjectId(String(tenantId)),broadcastId:new mongoose.Types.ObjectId(String(broadcastId))}},{$group:{_id:"$status",count:{$sum:1}}}]);
 const summary=Object.fromEntries(counts.map(x=>[x._id,x.count]));
 if(!pending)await Broadcast.updateOne({_id:broadcastId,tenantId,status:"dispatching"},{$set:{status:(summary.failed||summary.skipped)?"partially_failed":"completed",completedAt:new Date(),queuedCount:summary.queued||0,failedCount:summary.failed||0,skippedCount:summary.skipped||0},$unset:{dispatchToken:1}});
 return{recipientCount:broadcast.recipientCount,queuedCount:queued,pendingCount:pending};
}
export async function processDueBroadcasts({limit=5}={}){const due=await Broadcast.find({$or:[{status:"scheduled",scheduledAt:{$lte:new Date()}},{status:"dispatching"}]}).select("_id tenantId").sort({scheduledAt:1,createdAt:1}).limit(Math.min(Math.max(limit,1),10)).lean();let processed=0;for(const b of due){try{await dispatchBroadcast({tenantId:b.tenantId,broadcastId:b._id});processed++;}catch(e){if(e.code!=="BROADCAST_CONFLICT")throw e;}}return{processed};}
export async function cancelBroadcast({tenantId,broadcastId,actorUserId}){const session=await mongoose.startSession();try{let result;await session.withTransaction(async()=>{result=await Broadcast.findOneAndUpdate({_id:broadcastId,tenantId,status:{$in:["draft","scheduled"]}},{$set:{status:"cancelled",cancelledAt:new Date(),updatedBy:actorUserId},$push:{auditTrail:{action:"cancelled",actorUserId}}},{new:true,session});if(!result)throw Object.assign(new Error("Only draft or scheduled broadcasts can be cancelled"),{code:"BROADCAST_CONFLICT"});});return result;}finally{await session.endSession();}}
export const broadcastLimits=Object.freeze({maxRecipients:MAX_RECIPIENTS,chunkSize:CHUNK_SIZE});
