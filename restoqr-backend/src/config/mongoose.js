import mongoose from 'mongoose';
import { tenantPlugin } from '../plugins/tenant.js';

// Every model imports mongoose from here, so the tenant plugin is guaranteed to be registered
// before any schema is compiled. Do not import 'mongoose' directly in model files.
mongoose.plugin(tenantPlugin);
mongoose.set('strictQuery', true);

export default mongoose;
