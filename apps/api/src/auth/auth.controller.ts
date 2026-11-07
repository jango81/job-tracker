import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { API_VERSION, REFRESH_TOKEN_COOKIE } from '@/common/constants.js';
import { CurrentUser } from '@/common/decorators/current-user.decorator.js';
import { Public } from '@/common/decorators/public.decorator.js';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user.interface.js';
import { ApiProblemResponses } from '@/exceptions/decorators/api-problem-responses.decorator.js';
import {
  LOGIN_THROTTLE,
  LOGOUT_THROTTLE,
  REFRESH_THROTTLE,
  REGISTER_THROTTLE,
} from '@/throttling/throttling.constants.js';
import { UserResponseDto } from '@/users/dto/user-response.dto.js';
import { AUTH_ROUTE } from './auth.constants.js';
import { AuthService } from './auth.service.js';
import { Client } from './decorators/client-info.decorator.js';
import { AccessTokenResponseDto } from './dto/access-token-response.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import type { ClientInfo } from './interfaces/client-info.interface.js';
import type { IssuedSession } from './interfaces/issued-session.interface.js';
import { AccessTokenResponseMapper } from './mappers/access-token-response.mapper.js';
import { RefreshTokenCookie } from './refresh-token-cookie.service.js';

/** Documents the refresh token cookie set by register, login and refresh. */
const SET_COOKIE_HEADER = {
  'Set-Cookie': {
    description: `${REFRESH_TOKEN_COOKIE}=<token>; Max-Age=<seconds left in the session>; Path=/api/v1/auth; HttpOnly; Secure; SameSite=Strict`,
    schema: { type: 'string' },
  },
};

/** Registration, login, token refresh, logout and the current user. */
@ApiTags('auth')
@Controller({ path: AUTH_ROUTE, version: API_VERSION })
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly cookie: RefreshTokenCookie,
    private readonly responses: AccessTokenResponseMapper,
  ) {}

  @Post('register')
  @Public()
  @Throttle({ default: REGISTER_THROTTLE })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Register an account',
    description:
      'Creates an account and its first session. Returns an access token and sets the refresh token cookie. ' +
      'An email that is already registered returns 409 conflict with a generic detail. ' +
      'This reveals that the email has an account: a deliberate usability trade-off, limited by a strict rate limit.',
  })
  @ApiCreatedResponse({
    type: AccessTokenResponseDto,
    headers: SET_COOKIE_HEADER,
  })
  @ApiProblemResponses(400, 409, 429, 503)
  async register(
    @Body() dto: RegisterDto,
    @Client() client: ClientInfo,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessTokenResponseDto> {
    return this.respond(response, await this.auth.register(dto, client));
  }

  @Post('login')
  @Public()
  @Throttle({ default: LOGIN_THROTTLE })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Log in',
    description:
      'Opens a session. An unknown email and a wrong password return the same 401, with the same timing.',
  })
  @ApiOkResponse({ type: AccessTokenResponseDto, headers: SET_COOKIE_HEADER })
  @ApiProblemResponses(400, 401, 429, 503)
  async login(
    @Body() dto: LoginDto,
    @Client() client: ClientInfo,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessTokenResponseDto> {
    return this.respond(response, await this.auth.login(dto, client));
  }

  @Post('refresh')
  @Public()
  @Throttle({ default: REFRESH_THROTTLE })
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth(REFRESH_TOKEN_COOKIE)
  @ApiOperation({
    summary: 'Refresh the access token',
    description:
      'Rotates the refresh token from the cookie: returns a new access token and sets a new cookie. ' +
      'The old refresh token stops working. The session end does not move.',
  })
  @ApiOkResponse({ type: AccessTokenResponseDto, headers: SET_COOKIE_HEADER })
  @ApiProblemResponses(401, 429, 503)
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessTokenResponseDto> {
    const issued = await this.auth.refresh(this.cookie.read(request));
    return this.respond(response, issued);
  }

  @Post('logout')
  @Public()
  @Throttle({ default: LOGOUT_THROTTLE })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth(REFRESH_TOKEN_COOKIE)
  @ApiOperation({
    summary: 'Log out',
    description:
      'Deletes the session of the refresh token cookie and always clears the cookie, also when the cookie ' +
      'is missing or the session is unknown. Needs no access token, so it works after the access token expired. ' +
      'The access token stays valid until it expires.',
  })
  @ApiNoContentResponse({ description: 'Logged out; the cookie is cleared.' })
  @ApiProblemResponses(429, 503)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.logout(this.cookie.read(request));
    this.cookie.clear(response);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get the current user' })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiProblemResponses(401, 429, 503)
  me(@CurrentUser() user: AuthenticatedUser): Promise<UserResponseDto> {
    return this.auth.getCurrentUser(user.userId);
  }

  /** Sets the refresh token cookie and returns the access token body. */
  private respond(
    response: Response,
    issued: IssuedSession,
  ): AccessTokenResponseDto {
    this.cookie.write(
      response,
      issued.refreshToken,
      issued.refreshTokenExpiresAt,
    );
    return this.responses.toResponse(issued);
  }
}
