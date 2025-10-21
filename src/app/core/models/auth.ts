import { User } from './user';

export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthResponse {
  token: string;
  token_type: string;
  roles: string[];
  user: User;
}
