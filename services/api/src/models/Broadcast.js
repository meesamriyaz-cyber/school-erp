import mongoose from "mongoose";
const broadcastSchema = new mongoose.Schema({
 tenantId:{type:mongoose.Schema.Types.ObjectId,ref:"Tenant",required:true,immutable:true},
 title:{type:String,required:true,trim:true,minlength:3,maxlength:160},
 body:{type:String,required:true,trim:true,minlength:1,maxlength:10000},
 audience:{scope:{type:String,enum:["school","class","section","selected"],required:true},academicYearId:{type:mongoose.Schema.Types.ObjectId,ref:"AcademicYear",default:null},classId:{type:mongoose.Schema.Types.ObjectId,ref:"SchoolClass",default:null},sectionId:{type:mongoose.Schema.Types.ObjectId,ref:"Section",default:null},roles:{type:[String],enum:["student","parent","teacher","school_admin","principal","accountant","librarian","transport_manager"],default:["student","parent"]},studentIds:{type:[mongoose.Schema.Types.ObjectId],default:[]}},
 status:{type:String,enum:["draft","scheduled","dispatching","completed","partially_failed","cancelled"],default:"draft",required:true},
 scheduledAt:{type:Date,default:null},dispatchedAt:{type:Date,default:null},snapshotAt:{type:Date,default:null},completedAt:{type:Date,default:null},cancelledAt:{type:Date,default:null},
 recipientCount:{type:Number,default:0,min:0},queuedCount:{type:Number,default:0,min:0},failedCount:{type:Number,default:0,min:0},skippedCount:{type:Number,default:0,min:0},
 createdBy:{type:mongoose.Schema.Types.ObjectId,ref:"User",required:true,immutable:true},updatedBy:{type:mongoose.Schema.Types.ObjectId,ref:"User",required:true},dispatchToken:{type:String,default:null,select:false},
 auditTrail:{type:[{action:{type:String,enum:["created","updated","scheduled","dispatched","cancelled"],required:true},actorUserId:{type:mongoose.Schema.Types.ObjectId,ref:"User",required:true},changedAt:{type:Date,default:Date.now}}],default:[]}
},{timestamps:true,versionKey:false,strict:"throw"});
broadcastSchema.index({tenantId:1,status:1,scheduledAt:1});
broadcastSchema.index({tenantId:1,createdAt:-1,_id:-1});
export default mongoose.models.Broadcast||mongoose.model("Broadcast",broadcastSchema);
