import mongoose from "mongoose";
const schema=new mongoose.Schema({
 tenantId:{type:mongoose.Schema.Types.ObjectId,ref:"Tenant",required:true,immutable:true},
 broadcastId:{type:mongoose.Schema.Types.ObjectId,ref:"Broadcast",required:true,immutable:true},
 recipientUserId:{type:mongoose.Schema.Types.ObjectId,ref:"User",required:true,immutable:true},
 recipientRole:{type:String,enum:["student","parent","teacher"],required:true,immutable:true},
 relatedStudentIds:{type:[mongoose.Schema.Types.ObjectId],default:[],immutable:true},
 status:{type:String,enum:["pending","queued","failed","skipped","cancelled"],default:"pending"},
 notificationId:{type:mongoose.Schema.Types.ObjectId,ref:"Notification",default:null},
 reason:{type:String,default:null,maxlength:200}
},{timestamps:true,versionKey:false,strict:"throw"});
schema.index({tenantId:1,broadcastId:1,recipientUserId:1},{unique:true,name:"unique_broadcast_recipient"});
schema.index({tenantId:1,broadcastId:1,status:1,_id:1});
export default mongoose.models.BroadcastRecipient||mongoose.model("BroadcastRecipient",schema);
