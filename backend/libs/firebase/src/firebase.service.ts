import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { ServiceUnavailableError } from "@app/common";

@Injectable()
export class FirebaseService {
  private readonly logger = new Logger(FirebaseService.name);
  private app: App | null = null;

  constructor(private readonly config: ConfigService) {
    this.init();
  }

  get isConfigured(): boolean {
    const projectId = this.config.get<string>("FIREBASE_PROJECT_ID");
    const clientEmail = this.config.get<string>("FIREBASE_CLIENT_EMAIL");
    const privateKey = this.config.get<string>("FIREBASE_PRIVATE_KEY");
    return Boolean(
      projectId &&
        clientEmail &&
        privateKey &&
        !privateKey.includes("YOUR_PRIVATE_KEY") &&
        !privateKey.includes("your_"),
    );
  }

  private init(): void {
    if (!this.isConfigured) {
      this.logger.warn("Firebase Admin chưa cấu hình (FIREBASE_PROJECT_ID/CLIENT_EMAIL/PRIVATE_KEY).");
      return;
    }
    if (this.app) return;
    if (getApps().length > 0) {
      this.app = getApps()[0];
      return;
    }
    const privateKey = (this.config.get<string>("FIREBASE_PRIVATE_KEY") ?? "").replace(/\\n/g, "\n");
    this.app = initializeApp({
      credential: cert({
        projectId: this.config.get<string>("FIREBASE_PROJECT_ID"),
        clientEmail: this.config.get<string>("FIREBASE_CLIENT_EMAIL"),
        privateKey,
      }),
    });
  }

  private requireApp(): App {
    if (!this.app) {
      this.init();
    }
    if (!this.app) throw new ServiceUnavailableError("Chưa cấu hình Firebase Admin SDK.");
    return this.app;
  }

  get db(): Firestore {
    return getFirestore(this.requireApp());
  }

  get auth(): Auth {
    return getAuth(this.requireApp());
  }
}
